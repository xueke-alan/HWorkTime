"""Reproduce the code-only port from the pinned local git checkout."""
import json
import re
import subprocess
import sys
from pathlib import Path
from offline_source import keep_media, localize_source, use_local_media

PIN = "7b4efb3ec7bb83b414c246a083d805949f81ecfa"
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets/vendor/pocket-companion"
REPO = sys.argv[1]

def git(*args):
    return subprocess.check_output(["git", "-C", REPO, *args])

def source(path):
    return git("show", f"{PIN}:{path}").decode("utf-8-sig").replace("\r\n", "\n")

def write(path, value):
    target = OUT / path
    target.parent.mkdir(parents=True, exist_ok=True)
    if path in {"screen.html", "src/App.js", "src/PetDefinition.js", "src/Utils.js",
                "src/app/handlers.js", "styles.css", "themes.css"}:
        value = re.sub(r"[ \t]+$", "", value, flags=re.M)
        value = re.sub(r"^( +)\t+", lambda match: match[0].expandtabs(4), value, flags=re.M)
    target.write_text(value, encoding="utf-8", newline="\n")

entry = source("index.html")
scripts = re.findall(r'<script (?:defer )?src="((?:resources|src)/[^"]+)"', entry)
scripts.remove("src/libs/idb-keyval.js")
scripts.insert(scripts.index("resources/data/GrowthChart.js") + 1, "src/OfflinePet.js")
scripts[scripts.index("src/Main.js"):scripts.index("src/Main.js")] = ["language.js", "letter-chain.js", "embedded.js"]
assets = {}
for row in git("ls-tree", "-rl", PIN, "--", "resources", "src/libs/font-awesome/webfonts").decode().splitlines():
    meta, path = row.split("\t")
    if not path.startswith("resources/data/") and keep_media(path):
        assets[path] = meta.split()[2]
write("asset-list.json", json.dumps(assets, indent=2))

for path in [*scripts, "styles.css", "themes.css",
             "src/libs/font-awesome/css/fontawesome.min.css", "src/libs/font-awesome/css/solid.min.css"]:
    if path in ("language.js", "letter-chain.js", "embedded.js", "src/OfflinePet.js"):
        continue
    code = source(path)
    code = localize_source(path, code)
    # Inline placeholder artwork is also subject to the separate asset terms.
    code = re.sub(r'data:image/png;base64,[A-Za-z0-9+/=]+', '', code)
    if path == "src/Main.js":
        code = re.sub(r'function handleServiceWorker\(\).*?(?=const showError)', '', code, flags=re.S)
        code = code.replace('handleServiceWorker();\nApp.init();', 'App.init().catch(error => PocketHost.fail(error));')
        code = code.replace(
            "        this.image.onerror = () => {\n            this.image.src = '';\n        }\n",
            "",
            1,
        )
    if path == "src/App.js":
        code = code.replace('const App = {', 'const defaultPlayerName = "家长";\n\nconst App = {', 1)
        code = code.replace('    userName: null,', '    userName: defaultPlayerName,', 1)
        code = code.replace(
            '        App.userName = userName === "null" ? null : userName;',
            '        App.userName =\n'
            '            typeof userName === "string" && userName.trim() && userName !== "null"\n'
            '                ? userName\n'
            '                : defaultPlayerName;',
            1,
        )
        code = code.replace(
            'const toLetters = (text) => text\n            .split("")',
            'const toLetters = (text) => [...App.translateText(text, { protectExactName: false })]',
            1,
        )
        for field in ("name", "type"):
            code = code.replace(
                "${randomPull." + field + "}",
                "${App.translateText(randomPull." + field + ", { protectExactName: false })}",
                1,
            )
        code = code.replace('<span>x${count}</span>', '<span>×${count}</span>', 1)
        code = code.replace(
            '                                App.displayPopup(\n'
            '                                    `You\'ve redeemed <b>x${amount} ${foodKey}</b>`,',
            '                                const foodName = App.translateText(foodKey, {\n'
            '                                    protectExactName: false,\n'
            '                                });\n'
            '                                App.displayPopup(\n'
            '                                    `You\'ve redeemed <b>x${amount} ${foodName}</b>`,',
            1,
        )
        code = code.replace(
            '                App.displayConfirm(\n'
            '                    `Welcome back!\\n<b>${App.petDefinition.name}</b> missed you in those <b>${message}</b> you were away`,',
            '                const welcome = App.displayConfirm(\n'
            '                    `Welcome back!\\n<b>◆</b> missed you in those <b>${message}</b> you were away`,',
            1,
        )
        code = re.sub(
            r'(const welcome = App\.displayConfirm\(\n.*?\n                \);)',
            lambda match: match[0] + (
                '\n                const petName = welcome.querySelector(".surface-stylized b");'
                '\n                petName.classList.add("text-transform-none");'
                '\n                petName.setAttribute("translate", "no");'
                '\n                petName.textContent = App.petDefinition.name;'
            ),
            code,
            count=1,
            flags=re.S,
        )
        code = code.replace(
            '    displayMessageBubble: function (content, icon = "", pitch) {\n'
            '        let splitContent = content;\n'
            '        if (!containsHtmlTags(content)) {\n'
            '            splitContent = content\n'
            '                .split("")',
            '    displayMessageBubble: function (\n'
            '        content,\n'
            '        icon = "",\n'
            '        pitch,\n'
            '        { literal = false } = {},\n'
            '    ) {\n'
            '        let splitContent = content;\n'
            '        if (!containsHtmlTags(content)) {\n'
            '            // Translate the full phrase before building its animated characters.\n'
            '            if (!literal)\n'
            '                content = App.translateText?.(content, { protectExactName: false }) ?? content;\n'
            '            splitContent = [...content]',
            1,
        )
        code = code.replace('        document.addEventListener("keydown", (event) => {\n',
                            '        document.addEventListener("keydown", (event) => {\n'
                            '            if (\n'
                            '                event.isComposing ||\n'
                            '                event.keyCode === 229 ||\n'
                            '                event.target?.matches?.("input, textarea") ||\n'
                            '                event.target?.isContentEditable\n'
                            '            ) return;\n\n', 1)
        code = re.sub(r'                image.onerror = \(\) => \{\s*const fallbackDataUri.*?\n                \};',
                      '                image.onerror = () => reject(PocketHost.resourceError(url));', code, flags=re.S)
        code = re.sub(r'        // screen / shell size.*?(?=        // classic main menu layout)', '', code, flags=re.S)
        code = code.replace('document.querySelector(".logo").ondblclick = () => App.takeScreenshot();', '')
        code = re.sub(r'        const localStorageItemKeys = .*?(?=        setItem\("pet")',
                      '        const savingData = [];\n        const setItem = (key, value) => savingData.push([key, value]);\n\n', code, flags=re.S)
        code = re.sub(r'        const getLocalStorageItem = .*?(?=        const pet = await getItem)',
                      '        const getItem = async (key, fallback) => (await window.idbKeyval.get(key)) ?? fallback;\n', code, flags=re.S)
        code = re.sub(r'        if \(\n            addEvent\(\n                ' + re.escape(chr(96)+'update_30_notice'+chr(96)) + r'.*?(?=\n    },\n)', '', code, flags=re.S)
    if path == "src/PetDefinition.js":
        start = code.index('    getPossibleEvolutions(')
        end = code.index('    addFriend(', start)
        code = code[:start] + (
            '    getPossibleEvolutions(isNpc, returnAll){\n'
            '        return PocketPetOffline.evolveChoices(this, App.settings, random, {\n'
            '            npc: Boolean(isNpc),\n'
            '            playerStage: App.petDefinition?.getLifeStage(),\n'
            '            all: Boolean(returnAll),\n'
            '            stage: this.lifeStage,\n'
            '            fallbackSprite: () => App.getRandomPetDef(this.lifeStage)?.sprite,\n'
            '        });\n'
            '    }\n\n'
        ) + code[end:]
    if path == "src/app/handlers.js":
        code = code.replace(
            '            const unlockEventState = App.getEvent(unlockEventName);',
            '            const unlockEventState = App.getEvent(unlockEventName);\n'
            '            const title = App.translateText(name, { protectExactName: false });',
            1,
        )
        code = code.replace('<small>${name}</small>${badge}', '<small>${title}</small>${badge}', 1)
        code = code.replace('fa-lock"></i> ${name}</small>', 'fa-lock"></i> ${title}</small>', 1)
        code = code.replace(
            '                    if (!condition) return true;\n'
            '                    App.displayConfirm(\n'
            '                        `<b>${name}</b> <br><br> ${description}`,',
            '                    if (!condition) return true;\n'
            '                    const details = App.translateText(description, {\n'
            '                        protectExactName: false,\n'
            '                    });\n'
            '                    App.displayConfirm(\n'
            '                        `<b>${title}</b> <br><br> ${details}`,',
            1,
        )
        code = code.replace('${infoPanelContent}', '${App.translateText(infoPanelContent)}', 1)
        code = code.replace('                    name: `Enter Underworld`,\n',
                            '                    name: `Enter Underworld`,\n'
                            '                    ellipsisLength: 16,\n', 1)
        code = code.replace(
            'Working takes real-time minutes ${App.getIcon("clock", true)}, you can close the game while your pet is at work and come back later.',
            '${App.getIcon("clock", true)} Work progresses in real time. You can close the game while your pet is at work and come back later.',
            1,
        )
        code = code.replace('Visit the park to find new friends<small>',
                            'Visit the park to find new friends</small>', 1)
        code = code.replace('<span class="ellipsis overflow-hidden">${friendDef.name}</span>',
                            '<span class="ellipsis overflow-hidden" translate="no">${friendDef.name}</span>', 1)
        start = code.index("    open_social_media: function () {")
        end = code.index("\n    open_", start)
        social = code[start:end]
        social = social.replace(
            "        function showPost(",
            '        const displayName = (name) => {\n'
            '            const label = document.createElement("span");\n'
            '            label.setAttribute("translate", "no");\n'
            '            label.textContent = name;\n'
            '            return label;\n'
            '        };\n'
            '        function showPost(',
            1,
        )
        social = social.replace('let postText = post.querySelector(".post-text");',
                                'const postText = post.querySelector(".post-text");\n            let caption;', 1)
        social = social.replace('post.querySelector(".post-header").innerHTML = petDefinition.name;',
                                'post.querySelector(".post-header").replaceChildren(displayName(petDefinition.name));', 1)
        social = social.replace("postText.innerHTML =", "caption =").replace("caption = text; // text", "caption = text;")
        social = social.replace(
            '        }\n\n        const showRandomPost =',
            '            postText.setAttribute("translate", "no");\n'
            '            postText.textContent = App.translateText(caption, { protectExactName: false });\n'
            '        }\n\n        const showRandomPost =',
            1,
        )
        social = social.replace(
            '                                    App.displayConfirm(\n'
            '                                        `Send a friend request to this pet?<br><b>${otherPetDef.getCSprite()} ${otherPetDef.name}</b>`,',
            '                                    const recipient = displayName(otherPetDef.name).outerHTML;\n'
            '                                    App.displayConfirm(\n'
            '                                        `Send a friend request to this pet?<br><b>${otherPetDef.getCSprite()} ${recipient}</b>`,',
            1,
        )
        social = social.replace('                                                    if (\n'
                                '                                                        !willAcceptFriendRequest',
                                '                                                    const sender = displayName(App.petDefinition.name).outerHTML;\n'
                                '                                                    if (\n'
                                '                                                        !willAcceptFriendRequest', 1)
        social = social.replace('${otherPetDef.name} <b style="color: #ff6e74">declined</b> ${App.petDefinition.name}',
                                '${recipient} <b style="color: #ff6e74">declined</b> ${sender}', 1)
        social = social.replace('${otherPetDef.name} <b style="color: #87cf00">accepted</b> ${App.petDefinition.name}',
                                '${recipient} <b style="color: #87cf00">accepted</b> ${sender}', 1)
        social = social.replace('${App.petDefinition.name} is already friends with ${otherPetDef.name}!',
                                '${sender} is already friends with ${recipient}!', 1)
        code = code[:start] + social + code[end:]
        code = code.replace(
            '${icon} <span class="ellipsis overflow-hidden">${name}</span>',
            '${icon} <span class="ellipsis overflow-hidden"${friendDef.name ? \' translate="no"\' : ""}>${name}</span>',
            1,
        )
        code = code.replace(
            '                                        App.displayConfirm(\n'
            '                                            ...GenericUIDef.singleConfirm(\n'
            '                                                `${UIComponent.PetDefMessageHead({ friendDef })}\n'
            '                                                    <q>${answer}</q>`,\n'
            '                                            ),\n'
            '                                        );',
            '                                        const dialog = App.displayConfirm(\n'
            '                                            ...GenericUIDef.singleConfirm(\n'
            '                                                `${UIComponent.PetDefMessageHead({ friendDef })}\n'
            '                                                    <q class="pocket-message-answer"></q>`,\n'
            '                                            ),\n'
            '                                        );\n'
            '                                        App.renderStoryText(\n'
            '                                            dialog.querySelector(".pocket-message-answer"),\n'
            '                                            answer,\n'
            '                                            { sentence: true, protectedText: [value], speakers: [friendDef.name] },\n'
            '                                        );',
            1,
        )
        code = code.replace(
            '${hole.skillDescription}</small>',
            '${App.translateText?.(hole.skillDescription) ?? hole.skillDescription}</small>',
            1,
        )
        start = code.index('    open_room_background_list: function')
        end = code.index('    open_shell_background_list: function', start)
        room_catalog = code[start:end]
        room_catalog = room_catalog.replace(
            '            const icon = current.icon || current.image;',
            '            const icon = current.icon || current.image;\n'
            '            const name = room.toUpperCase();\n'
            '            const label =\n'
            '                App.translateText?.(name, {\n'
            '                    context: "room",\n'
            '                    protectExactName: false,\n'
            '                }) ?? name;',
            1,
        ).replace('${room.toUpperCase()}', '${label}')
        code = code[:start] + room_catalog + code[end:]
        code = code.replace(
            '`Scratch a <div class="bold whitespace-no-wrap">${App.getIcon("ticket", true)} lucky ticket</div> once a day for free!`',
            '`<div class="bold whitespace-no-wrap">${App.getIcon("ticket", true)} Lucky Ticket</div>One free scratch per day!`',
            1,
        )
        code = code.replace('name = value.slice(0, 32);', 'name = [...value].slice(0, 32).join("");', 1)
        code = code.replace('                        App.displayPopup(\n'
                            '                            `Name set to "${App.pet.petDefinition.name}"`,\n'
                            '                        );',
                            '                        const popup = App.displayPopup(\n'
                            '                            \'<span translate="no" style="white-space: pre-wrap; overflow-wrap: anywhere"></span>\',\n'
                            '                        );\n'
                            '                        popup.querySelector("span").textContent =\n'
                            '                            App.translateText(\'Name set to "◆"\').replace(\n'
                            '                                "◆",\n'
                            '                                () => App.pet.petDefinition.name,\n'
                            '                            );', 1)
        code = code.replace(
            '        const genderButton = element.querySelector("#gender");',
            '        const submit = element.querySelector(".buttons-container button");\n'
            '        element.querySelector("input").addEventListener("keydown", (event) => {\n'
            '            if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || event.repeat)\n'
            '                return;\n'
            '            event.preventDefault();\n'
            '            submit.click();\n'
            '        });\n'
            '        const genderButton = element.querySelector("#gender");',
            1,
        )
        code = re.sub(r'        const validate = \(username\) => \{.*?\n        \};\n\n', '', code, count=1, flags=re.S)
        code = code.replace('username = (username || "").toString().toLowerCase();', 'username = username.trim();', 1)
        code = code.replace('if (!validate(username))', r'if (!/^[\p{L}\p{Nd}][\p{L}\p{M}\p{Nd}]*$/u.test(username))', 1)
        code = code.replace('Username is not valid. Please use A-Z letters and numbers.',
                            'Use letters or numbers in your username.', 1)
        code = re.sub(r'                    if \(username.length < 5\).*?\n                        \);\n', '',
                      code, count=1, flags=re.S)
        code = code.replace('if (username.length > 18)', 'if ([...username].length > 18)', 1)
        code = re.sub(r'window.localStorage\?\.(?:removeItem|clear)\([^)]*\);', '', code)
        code = re.sub(r'\b(ui|list)\.appendChild\(content\);', r'\1.scrollArea.appendChild(content);', code)
        code = code.replace('parent: parentContainer,', 'parent: parentContainer.scrollArea,')
        start = code.index('    open_stats: function () {')
        end = code.index('    open_food_stats:', start)
        stats = code[start:end].replace('class="tabs"', 'class="tabs pocket-status-tabs"', 1)
        stats = stats.replace('class="inner-padding b-radius-10 flex-gap-2 flex flex-dir-col m mt-6"',
                              'class="pocket-status-summary"', 2)
        stats = stats.replace('    open_stats: function () {\n',
                              '    open_stats: function () {\n'
                              '        const evolutionBranch = PocketPetOffline.evolutionBranch(App.petDefinition, App.settings, {\n'
                              '            stage: App.petDefinition.lifeStage,\n'
                              '        });\n'
                              '        const { ratings } = PocketPetOffline.skills;\n'
                              '        const evolutionMark = (skill) =>\n'
                              '            ratings[skill] === evolutionBranch\n'
                              '                ? \'<span class="pocket-evolution-mark" role="img" aria-label="Current evolution branch" title="Current evolution branch"></span>\'\n'
                              '                : "";\n', 1)
        stats = stats.replace('<div id="tab-2" class="tab">\n'
                              '                        <div class="tab-content">\n'
                              '                            <div class="pocket-status-summary">',
                              '<div id="tab-2" class="tab">\n'
                              '                        <div class="tab-content">\n'
                              '                            <div class="pocket-status-summary pocket-skill-stats">', 1)
        for skill in ("Expression", "Logic", "Endurance"):
            stats = stats.replace(f'<div class="stats-label">{skill}</div>',
                                  f'<div class="stats-label">{skill}${{evolutionMark("{skill.lower()}")}}</div>', 1)
        stats = stats.replace('<div class="stats-label">Discipline</div>',
                              '<div class="stats-label">Discipline level</div>', 1)
        for rating, skill in enumerate(("endurance", "logic", "expression"), start=1):
            icon = f'${{App.getIcon("special:{skill}")}}'
            stars = f'${{getCareRatingIcons({rating}, undefined, 16)}}'
            stats = stats.replace(f'{icon}➜ {stars}', f'{stars} ➜ {icon}', 1)
        stats = stats.replace('                                <div class="flex-between align-center">\n'
                              '                                    <b>CARE:</b> <div style="display: inline-flex; gap: 1px">${getCareRatingIcons()}</div>',
                              '                                <div class="flex flex-dir-row align-center">\n'
                              '                                    <div class="stats-label">CARE:</div>\n'
                              '                                    <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("heart", true)}</b>\n'
                              '                                    <div class="pocket-status-stars" role="img" aria-label="${App.pet.stats.current_care} / ${App.pet.stats.max_care}">${getCareRatingIcons()}</div>', 1)
        code = code[:start] + stats + code[end:]
        start = code.index('    open_character_collection: function () {')
        end = code.index('    open_family_tree:', start)
        collection = code[start:end]
        collection = collection.replace('let unlockedCount = 0;',
                                        'const unlockedCharacters = [];\n        const lockedCharacters = [];')
        collection = collection.replace('const charactersDef = allCharacters.map((char) => {',
                                        'for (const char of allCharacters) {')
        collection = collection.replace('if (isUnlocked) unlockedCount++;\n            return {',
                                        'const group = isUnlocked ? unlockedCharacters : lockedCharacters;\n'
                                        '            group.push({')
        collection = collection.replace('            };\n        });', '            });\n        }')
        collection = collection.replace('${unlockedCount}', '${unlockedCharacters.length}')
        collection = collection.replace('charactersDef.forEach((def) => UI.create({ ...def, parent: content }));',
                                        'for (const def of [...unlockedCharacters, ...lockedCharacters]) {\n'
                                        '            UI.create({ ...def, parent: content });\n        }')
        code = code[:start] + collection + code[end:]
    if path == "src/Utils.js":
        start = code.index('const generateRandomSentence = ')
        end = code.index('\n}', start) + len('\n}')
        code = code[:start] + '''const generateRandomSentence = (render, isQuestion = Math.random() > 0.5) => {
    const {slot1, slot2, slot3, questionStarters} = wordBank;
    const words = isQuestion
        ? [randomFromArray(questionStarters), randomFromArray(slot3)]
        : [randomFromArray(slot1), randomFromArray(slot2), randomFromArray(slot3)];
    return render(words);
}''' + code[end:]
    if path == "src/Pet.js":
        code = code.replace('me.say(generateRandomSentence());',
                            'me.say(generateRandomSentence(App.renderPetSpeech));', 1)
        start = code.index('    showCurrentWant(withName){')
        end = code.index('    showThought(', start)
        code = code[:start] + '''    showCurrentWant(withName){
        const { type, item } = this.stats.current_want;
        if (!type) return;

        const bubble = this.showThought(type, item);
        bubble.openWantName = () => {
            const want = this.stats.current_want;
            if (want.type !== type || want.item !== item) return false;

            const previous = this.wantNameDisplay;
            if (previous?.display.isConnected && previous.type === type && previous.item === item)
                return true;

            previous?.display.remove();
            const friendName = type === App.constants.WANT_TYPES.playdate
                && this.petDefinition.friends?.at(item)?.name;
            const display = App.displayMessageBubble(this.petDefinition.getWantName(), "", undefined, {
                literal: Boolean(friendName),
            });
            this.wantNameDisplay = { type, item, display };
            setTimeout(() => {
                if (display.isConnected) display.close();
            }, 3500);
            return true;
        };
        if (withName) bubble.openWantName();
    }
''' + code[end:]
        end = code.index('    setLocalZBasedOnSelf(', start)
        thought_end = code.rindex('    }\n', start, end)
        code = code[:thought_end] + '        return bubble;\n' + code[thought_end:]
    if path == "src/Activities.js":
        code = code.replace(
            '<b>${otherPetDef.name}</b>\n                            is...',
            '<b translate="no">${otherPetDef.name}</b>\n                            is...',
            1,
        )
        code = re.sub(
            r'        const WORDS_PER_SCREEN = 8;\n.*?        let activeText = \'\';',
            '        const pages = App.getDialogPages(text);\n'
            '        let pageIndex = 0;\n'
            '        let activeText = [];',
            code, count=1, flags=re.S,
        )
        code = code.replace('<span class="dialog_text"></span>', '<span class="dialog_text" translate="no"></span>', 1)
        code = code.replace(
            '            const nextString = activeText.slice(0, currentLetterPointer);\n'
            '            if(dialogTextElement.innerHTML !== nextString){\n'
            '                App.playSpeechSound(nextString.slice(-1));\n'
            '                dialogTextElement.innerHTML = nextString;',
            "            const nextString = activeText.slice(0, currentLetterPointer).join('');\n"
            '            if(dialogTextElement.textContent !== nextString){\n'
            '                App.playSpeechSound(activeText[Math.min(currentLetterPointer, activeText.length) - 1]);\n'
            '                dialogTextElement.textContent = nextString;',
            1,
        )
        code = code.replace(
            "            const nextSetOfWords = textWords.slice(currentWordPointer, currentWordPointer + WORDS_PER_SCREEN).join(' ');\n"
            '            activeText = nextSetOfWords;\n'
            '            currentLetterPointer = 0;\n'
            '            if(!nextSetOfWords){',
            '            const nextPage = pages[pageIndex++];\n'
            '            activeText = nextPage ? [...nextPage] : [];\n'
            '            currentLetterPointer = 0;\n'
            '            if(!nextPage){',
            1,
        )
        code = code.replace('            currentWordPointer += WORDS_PER_SCREEN;\n', '', 1)
        code = code.replace(
            '        if(isAlreadyEnded) return;\n\n        App.toggleGameplayControls(false, () => {\n',
            '        if(isAlreadyEnded) return;\n\n        App.toggleGameplayControls(false, () => {\n'
            '            const duration = humanizeExactDuration(moment(currentRabbitHole.endTime).diff(moment()));\n'
            '            const name = App.petDefinition.name;\n'
            '            const status = hasVisualizer\n'
            '                ? `${name} will be done in <b>${duration}</b>.`\n'
            '                : `${name} will be back in <b>${duration}</b>.`;\n',
            1,
        )
        code = re.sub(
            r'                \$\{App\.petDefinition\.name\}\n'
            r'                will be \$\{hasVisualizer.*?\n                \)\}</b>\n',
            '                ${App.translateText?.(status) ?? status}\n',
            code, count=1, flags=re.S,
        )
        code = code.replace(
            '            App.displayPopup(\n'
            '                `You got <b>${matchingPrizes}</b>/<b>${prizeSlots.length}</b> right!`,',
            '            const result = `You matched <b>${matchingPrizes}</b> of <b>${prizeSlots.length}</b> symbols.`;\n'
            '            App.displayPopup(\n'
            '                App.translateText?.(result) ?? result,',
            1,
        )
        code = code.replace(
            'buttonsContainer.innerHTML = words.map((word, i) => `\n'
            '                    <div class="word-option cursor-pointer click-sound" id="${i}">\n'
            '                        ${word}\n'
            '                    </div>',
            'buttonsContainer.innerHTML = words.map((_, i) => `\n'
            '                    <div class="word-option cursor-pointer click-sound pocket-story-text" id="${i}"></div>',
            1,
        )
        letter_edits = [
            (
                "            const generator = new StoryGenerator();\n"
                "            generator.deserialize(STORIES.a0);\n\n"
                "            const scorer = new ChainLetterScorer(generator);\n\n",
                "            const letter = createPostOfficeLetter();\n",
            ),
            ("            let text = '';\n", ""),
            (
                "            const buttonsContainer = container.querySelector('#buttons');\n",
                "            const buttonsContainer = container.querySelector('#buttons');\n"
                "            const language = PocketHost.words.letterCorpus ? PocketHost.locale : 'en';\n"
                "            buttonsContainer.lang = language;\n"
                "            buttonsContainer.setAttribute('translate', 'no');\n",
            ),
            (
                "                        const score = scorer.scoreLetter(text);\n"
                "                        const rating = scorer.rate(score);\n\n",
                "                        const rating = letter.rating();\n",
            ),
            ("onSend?.(text, rating);", "onSend?.(rating);"),
            (
                "                const lastWord = text.split(' ').at(-1);\n"
                "                const words = generator.getRandomNextWords(lastWord, 6);",
                "                const words = letter.choices();",
            ),
            (
                "                buttons.forEach((button, i) => {\n"
                "                    button.onclick = () => {\n"
                "                        const nextWord = words[i];\n"
                "                        text = `${text} ${nextWord}`;\n"
                "                        textContainer.textContent = `${text}.`;",
                "                buttons.forEach((button, i) => {\n"
                "                    const word = words[i];\n"
                "                    button.textContent = letter.choiceLabel(word);\n"
                "                    button.onclick = () => {\n"
                "                        letter.append(word);\n"
                "                        textContainer.lang = language;\n"
                "                        textContainer.setAttribute('translate', 'no');\n"
                "                        textContainer.classList.add('pocket-story-text');\n"
                "                        textContainer.textContent = letter.preview();",
            ),
            (
                "                        if(text.split(' ').length > 3){\n"
                "                            sendButton.disabled = false;\n"
                "                        }",
                "                        sendButton.disabled = !letter.canSend();",
            ),
            ("onSend: (letterContent, letterRating) => {", "onSend: (letterRating) => {"),
        ]
        start = code.index("        const displayLetterWriting = (")
        end = code.index("        openMenu();\n    }", start)
        letter_code = code[start:end]
        for old, new in letter_edits:
            if old not in letter_code:
                raise ValueError(f"Post Office import source differs at {old!r}")
            letter_code = letter_code.replace(old, new, 1)
        code = code[:start] + letter_code + code[end:]
    if path == "src/UiHelper.js":
        code = code.replace(
            '<small class="bold">${friendDef.name}</small>',
            '<small class="bold" translate="no">${friendDef.name}</small>',
            1,
        )
        code = code.replace("        list.transitionAnim = () => {", "        list.scrollArea = list;\n        list.transitionAnim = () => {")
        code = re.sub(r"            list\.(classList\.(?:add|remove)\('menu-animation'\)|offsetWidth);",
                      r'            list.scrollArea.\1;', code)
        code = code.replace("            list.style.paddingTop = '0';", "            list.classList.replace('menu-animation', 'pocket-list-with-header');")
        code = code.replace('bold sticky-top no-anim', 'bold no-anim')
        code = code.replace("            })\n        }\n        UI.attachScrollableIndicator(list);",
                            "            });\n            list.scrollArea = UI.empty('pocket-menu-scroll menu-animation');\n"
                            "            list.appendChild(list.scrollArea);\n        }\n        UI.attachScrollableIndicator(list.scrollArea);")
        code = code.replace('listContainer?.appendChild(content);', 'listContainer?.scrollArea.appendChild(content);')
    if path == "src/App.js":
        code = code.replace('parent: container,\n            className: "phone-menu",',
                            'parent: container.scrollArea,\n            className: "phone-menu",')
        code = code.replace('            list.appendChild(element);',
                            '            if (list.scrollArea !== list) {\n'
                            '                element.style.setProperty(\n'
                            '                    "--child-index",\n'
                            '                    Math.min(list.scrollArea.childElementCount + 1, 11),\n'
                            '                );\n            }\n            list.scrollArea.appendChild(element);')
        code = code.replace('                    [...previousListItem.children].forEach((child) =>',
                            '                    const scrollArea =\n'
                            '                        previousListItem.scrollArea || previousListItem;\n'
                            '                    [...scrollArea.children].forEach((child) =>')
        code = re.sub(r'        document.addEventListener\("DOMContentLoaded", function \(event\) \{\s*initializeRenderer\(\);\s*\}\);', '        setTimeout(initializeRenderer, 0);', code)
        code = re.sub(r'        if \(navigator.storage && "persist" in navigator.storage\).*?(?=        const observer)', '        App.isStoragePersistent = true;\n\n', code, flags=re.S)
    if path == "src/Definitions.js":
        for amount in (10, 5):
            reward = '                    App.addNumToObject(App.pet.inventory.food, rewardFoodName, '
            popup = (
                '                    App.displayPopup(`You\'ve received $200 and <br>'
                '${App.getFoodCSprite(rewardFoodInfo.sprite)}<br> '
                '<b>${rewardFoodName}</b> <small>x5</small>`);'
            )
            code = code.replace(
                '                    App.pet.stats.gold += 200;\n'
                + reward + f'{amount});\n' + popup,
                f'                    const rewardAmount = {amount};\n'
                '                    App.pet.stats.gold += 200;\n'
                + reward + 'rewardAmount);\n'
                + '                    const foodLabel = App.translateText(rewardFoodName, { protectExactName: false });\n'
                + popup.replace('${rewardFoodName}', '${foodLabel}').replace('x5</small>', 'x${rewardAmount}</small>'),
                1,
            )
    if path == "src/Missions.js":
        code = code.replace(
            '            ...chests.map(chest => {',
            '            ...chests.map(chest => {\n'
            '                const title = App.translateText(chest.name, { protectExactName: false });',
            1,
        )
        code = code.replace('+ chest.name', '+ title', 1)
        code = code.replace('<b>${chest.name}</b>', '<b>${title}</b>', 1)
        code = code.replace(
            '                                    ${title}',
            '                                    ${App.translateText(title, { protectExactName: false })}',
            1,
        )
        code = code.replace(
            'refreshes ${moment(Missions.refreshTime).fromNow()}',
            'refreshes in ${moment(Missions.refreshTime).fromNow(true)}',
            1,
        )
    if path in ("src/App.js", "src/app/handlers.js", "src/Missions.js"):
        code = re.sub(r'onclick="App\.displayPopup\((?:\'|\\' + chr(96) + r')(.*?)(?:\'|\\' + chr(96) + r')\)"', r'data-popup="\1"', code)
        code = code.replace('onclick="Missions.openRewardsMenu()"', 'data-rewards')
        code = re.sub(r'onclick="App.handlers.copyToClipboard\(\'(.*?)\'\)"', r'data-copy="\1"', code)
    if path == "styles.css":
        # The site offline packager collects url() paths, including CSS comments.
        code = re.sub(r"/\*[^*]*phone-app-bg\.svg[^*]*\*/", "", code)
    if path.endswith(".css"):
        # Font Awesome decorations always use their regular animation settings.
        code = re.sub(r'@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{(?:[^{}]|\{[^{}]*\})*\}', '', code)
    write(path, use_local_media(path, code))

subprocess.run(["git", "apply", str(Path(__file__).with_name("offline-state.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("name-display.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("underworld-travel.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("befriending-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("shop-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("friend-dialog-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("care-dialog-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("random-evolution.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("existing-ui-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("garden-cooking-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("room-furnishing-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("accessory-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("backyard-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("phone-social-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("collection-appearance-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("seasonal-localization.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("status-care.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("outdoor-controls.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("outdoor-navigation.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("minigame-balance.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("economy-balance.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("gender-rules.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("reward-rates.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("overnight-daycare.patch"))], cwd=ROOT, check=True)
subprocess.run(["git", "apply", str(Path(__file__).with_name("protect-parent-friends.patch"))], cwd=ROOT, check=True)

body = entry.split('<body class="theme-default">', 1)[1].split('<script src="resources/data')[0]
body = re.sub(r'<div class="dom-shell".*?</div>', '', body, flags=re.S)
body = re.sub(r' *<!-- loading text -->\s*<div class="loading-text">.*?</div>\s*\n', '', body, flags=re.S)
body = re.sub(r'<img class="(?:loading-logo blink|app-icon)"[^>]*></img>', '', body)
body = body.replace('onclick="App.handlers.open_main_menu();"', 'data-open-main-menu')
body = body.replace('onclick="document.querySelector(\'.error-container\').style.display = \'none\'"', 'data-close-error')
write("screen.html", body.strip())
write("scripts.json", json.dumps(scripts, indent=2))
