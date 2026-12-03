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
scripts[scripts.index("src/Main.js"):scripts.index("src/Main.js")] = ["language.js", "embedded.js"]
assets = {}
for row in git("ls-tree", "-rl", PIN, "--", "resources", "src/libs/font-awesome/webfonts").decode().splitlines():
    meta, path = row.split("\t")
    if not path.startswith("resources/data/") and keep_media(path):
        assets[path] = meta.split()[2]
write("asset-list.json", json.dumps(assets, indent=2))

for path in [*scripts, "styles.css", "themes.css",
             "src/libs/font-awesome/css/fontawesome.min.css", "src/libs/font-awesome/css/solid.min.css"]:
    if path in ("language.js", "embedded.js"):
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
        code = re.sub(r'                image.onerror = \(\) => \{\s*const fallbackDataUri.*?\n                \};',
                      '                image.onerror = () => reject(PocketHost.resourceError(url));', code, flags=re.S)
        code = re.sub(r'        // screen / shell size.*?(?=        // classic main menu layout)', '', code, flags=re.S)
        code = code.replace('document.querySelector(".logo").ondblclick = () => App.takeScreenshot();', '')
        code = re.sub(r'        const localStorageItemKeys = .*?(?=        setItem\("pet")',
                      '        const savingData = [];\n        const setItem = (key, value) => savingData.push([key, value]);\n\n', code, flags=re.S)
        code = re.sub(r'        const getLocalStorageItem = .*?(?=        const pet = await getItem)',
                      '        const getItem = async (key, fallback) => (await window.idbKeyval.get(key)) ?? fallback;\n', code, flags=re.S)
        code = re.sub(r'        if \(\n            addEvent\(\n                ' + re.escape(chr(96)+'update_30_notice'+chr(96)) + r'.*?(?=\n    },\n)', '', code, flags=re.S)
    if path == "src/app/handlers.js":
        code = re.sub(r'window.localStorage\?\.(?:removeItem|clear)\([^)]*\);', '', code)
        code = re.sub(r'\b(ui|list)\.appendChild\(content\);', r'\1.scrollArea.appendChild(content);', code)
        code = code.replace('parent: parentContainer,', 'parent: parentContainer.scrollArea,')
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
    if path == "src/Activities.js":
        code = code.replace('textContainer.textContent = `${text}.`;',
                            'const preview = `${text}.`;\n'
                            '                        textContainer.textContent = App.translateText?.(preview, { letter: true }) ?? preview;')
    if path == "src/UiHelper.js":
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

body = entry.split('<body class="theme-default">', 1)[1].split('<script src="resources/data')[0]
body = re.sub(r'<div class="dom-shell".*?</div>', '', body, flags=re.S)
body = re.sub(r'<img class="(?:loading-logo blink|app-icon)"[^>]*></img>', '', body)
body = body.replace('onclick="App.handlers.open_main_menu();"', 'data-open-main-menu')
body = body.replace('onclick="document.querySelector(\'.error-container\').style.display = \'none\'"', 'data-close-error')
write("screen.html", body.strip())
write("scripts.json", json.dumps(scripts, indent=2))
