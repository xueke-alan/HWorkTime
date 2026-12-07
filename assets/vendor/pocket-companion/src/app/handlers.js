function evolutionPreviewKey(pet, stage) {
    return JSON.stringify([pet.sprite, stage, pet.evolutionMode]);
}

function getSavedEvolutionPreview(pet, stage) {
    const view = pet.fortuneViews?.evolution;
    if (view?.key === evolutionPreviewKey(pet, stage) && Array.isArray(view.candidates) && view.candidates.length) {
        return view.candidates;
    }
}

App.handlers = {
    go_to_home: function () {
        App.temp[App.handlers.getOutsideActivityId()] = 1;
        App.pet.x = "0%";
        App.pet.targetX = 50;
    },
    go_to_park: function () {
        Activities.goToPark(false, () => App.handlers.open_activity_list(true));
    },
    go_to_clinic: function () {
        Activities.goToClinic(() => App.handlers.open_activity_list(true));
    },
    go_to_post_office: function () {
        Activities.goToPostOffice(() => App.handlers.open_activity_list(true));
    },
    show_attended_school_limit_message: function () {
        const time = App.translateText(moment(App.constants.SCHOOL.resetTime).format("h:mm A"), { protectExactName: false });
        return App.displayPopup(
            App.formatPetDialog`<b>${App.petDefinition}</b> has attended all of their classes today!<br><br>Come back tomorrow after <b>${time}</b>`,
            4000,
        );
    },
    go_to_school: function () {
        Activities.goToSchool(() => App.handlers.open_activity_list(true));
    },
    open_works_list: function () {
        const words = (text) => App.translateText(text, { protectExactName: false });
        const backFn = () => App.handlers.open_activity_list(true);

        const list = App.definitions.rabbit_hole_activities
            .filter((hole) => hole.type === "job")
            .sort((a, b) => Boolean(b.isNew) - Boolean(a.isNew))
            .sort(
                (a, b) =>
                    Boolean(b.condition && b.condition?.()) -
                    Boolean(a.condition && a.condition?.()),
            )
            .map((hole) => ({
                name: `
                        <div
                            style="max-width: 100%;"
                            class="flex-between flex-dir-col align-start width-full pointer-events-none overflow-hidden"
                        >
                            <div class="flex-between align-center width-full pointer-events-none">
                                <span class="overflow-hidden" style="margin-right: 10px">
                                    <div style="width: fit-content" class="${hole.label.length > 10 ? "marquee" : ""}">
                                        ${hole.icons ? `<span class="outlined-icon">${hole.icons.map((icon) => App.getIcon(icon, true)).join("")}</span>` : ""}
                                        ${hole.label}
                                    </div>
                                </span>

                                ${hole.isNew ? App.getBadge("new", "left red") : ""}

                                <span style="padding: 2px; margin: 0" class="flex flex-dir-col flex-gap-025 font-small">
                                    <span class="flex flex-gap-025 align-center">${App.getIcon("clock", true)}${Math.ceil(hole.duration / 1000 / 60)}</span>
                                    <span class="flex flex-gap-025 align-center">${App.getIcon("special:gold", true)}${App.handlers.getJobPay(hole)}</span>
                                </span>
                            </div>

                            ${
                                hole.skillDescription
                                    ? `<small class="marquee opacity-07 font-small">${words(hole.skillDescription)}</small>`
                                    : ""
                            }
                        </div>
                    `,
                class: "large",
                _disable: hole.condition && !hole.condition(),
                onclick: () => {
                    const agreedPay = App.handlers.getJobPay(hole);
                    return App.displayConfirm(
                        ...GenericUIDef.binaryConfirm({
                            text: App.formatPetDialog`${App.petDefinition} will work as <b>${words(hole.label)}</b> for <b>${words(humanizeExactDuration(hole.duration))}</b> and gets paid <b>${App.getIcon("special:gold", true)} ${String(agreedPay)}</b>`,
                            acceptLabel: "Accept",
                            declineLabel: "Cancel",
                            onAccept: () => {
                                if (App.pet.stats.current_rabbit_hole.name) return;
                                App.pet.stats.current_rabbit_hole = {
                                    name: hole.name,
                                    endTime: Date.now() + hole.duration,
                                    agreedPay,
                                };
                                Activities.goToCurrentRabbitHole();
                                App.save();
                            },
                        }),
                    );
                },
            }));

        return App.displayList(
            [
                ...list,
                {
                    name: `${App.getIcon("clock", true)} ${words("Work progresses in real time. You can close the game while your pet is at work and come back later.")}`,
                    type: "info",
                },
                {
                    name: `Ending work early will result in no rewards.`,
                    type: "info",
                    icon: "warning",
                },
            ],
            backFn,
        );
    },
    open_fortune_teller: function () {
        const pet = App.petDefinition;
        const stage = pet.lifeStage;
        const fate = PocketPetOffline.evolutionFate(pet);
        const limitReached = fate !== null && PocketPetOffline.evolutionFateChangePrice(fate) === null;
        const canPreview = !pet.stats.is_egg && !pet.stats.is_dead &&
            stage < PetDefinition.LIFE_STAGE.elder;
        const stillCurrent = () => App.petDefinition === pet && pet.lifeStage === stage &&
            !pet.stats.is_egg && !pet.stats.is_dead;
        const words = (text) => App.translateText(text, { protectExactName: false });
        const checkCurrent = () => {
            if (stillCurrent()) return true;
            App.displayPopup(words("Evolution changed. Open the fortune teller again."));
            return false;
        };
        const evolutionKey = evolutionPreviewKey(pet, stage);
        const viewedEvolution = () => {
            const current = PocketPetOffline.evolutionFate(pet);
            if (current?.changes > 0) return current.candidates;
            return getSavedEvolutionPreview(pet, stage);
        };
        const trackPreview = () => {
            const origin = App.getCurrentDisplay();
            const scene = App.currentScene;
            const frame = window.frameElement;
            return () => origin?.isConnected && App.getCurrentDisplay() === origin &&
                App.currentScene === scene && window.frameElement === frame && !frame?.pocketClosing &&
                !PocketHost.host?.isPaused?.();
        };
        const offerPreview = (question, { read, draw, remember, valid = checkCurrent, partner }) => {
            if (App.temp.savingFortune || !valid()) return;
            const play = (candidates) => {
                App.closeAllDisplays();
                Activities.goToFortuneTeller(partner, candidates);
            };
            const viewed = read();
            if (viewed) {
                play(viewed);
                return;
            }
            const canPresent = trackPreview();
            const purchase = async () => {
                if (App.temp.replacingSave || App.temp.savingFortune || !valid()) return;
                const saved = read();
                if (saved) {
                    play(saved);
                    return;
                }
                const candidates = draw();
                const { gold, current_fun: fun } = pet.stats;
                if (!candidates?.length || !App.pay(100)) return;
                const goldSpent = gold - pet.stats.gold;
                const funGained = pet.stats.current_fun - fun;
                const previousViews = pet.fortuneViews;
                App.temp.savingFortune = { pet, field: "fortuneViews", previous: previousViews, goldSpent, funGained };
                remember(candidates);
                try {
                    if (!await App.save(false, true)) throw Error("Fortune save unavailable");
                } catch {
                    pet.stats.gold += goldSpent;
                    pet.stats.current_fun -= funGained;
                    pet.fortuneViews = previousViews;
                    App.temp.lastSaved = App.time;
                    if (canPresent()) App.displayPopup(words("Could not save the fortune. Your coins were restored."));
                    return;
                } finally {
                    App.temp.savingFortune = false;
                }
                if (canPresent() && valid()) play(candidates);
            };
            return App.displayConfirm(question, [
                {
                    name: "yes ($100)",
                    onclick: () => { void purchase(); },
                },
                { name: "no", class: "back-btn", onclick: () => {} },
            ]);
        };
        const backFn = () => {
            App.handlers.open_activity_list(true);
        };
        return App.displayList(
            [
                {
                    _disable: !canPreview,
                    name: `<span>${words("Next Evolution")}</span>${viewedEvolution() ? ` <small>(${words("Free replay")})</small>` : ""}`,
                    onclick: () => {
                        const question = fate?.candidates.length === 1 ? App.formatPetDialog`Reveal ${pet}'s next form?` :
                            App.formatPetDialog`Do you want to see ${pet}'s <b>next possible evolution(s)</b> based on different <b>care ratings</b>?`;
                        return offerPreview(question, {
                            read: viewedEvolution,
                            draw: () => pet.getPossibleEvolutions(false, true),
                            remember: (candidates) => {
                                pet.fortuneViews = {
                                    ...pet.fortuneViews,
                                    evolution: { key: evolutionKey, candidates },
                                };
                            },
                        });
                    },
                },
                {
                    _ignore: !canPreview || !fate,
                    _disable: !getSavedEvolutionPreview(pet, stage) || limitReached || App.temp.savingFortune,
                    name: `<span>${words("Change fate")}</span>${limitReached ? ` <small>(${words("Limit reached")})</small>` : ""}`,
                    onclick: () => {
                        if (App.temp.savingFortune || !getSavedEvolutionPreview(pet, stage)) return true;
                        const price = PocketPetOffline.evolutionFateChangePrice(PocketPetOffline.evolutionFate(pet));
                        if (price === null) return true;
                        const canPresent = trackPreview();
                        return App.displayConfirm(
                            words("Replace this stage's evolution results? Some or all may stay the same."),
                            [
                                {
                                    name: words("Change fate ($◆)").replace("◆", price),
                                    onclick: () => {
                                        if (checkCurrent()) void App.handlers.change_evolution_fate(pet, stage, canPresent, price);
                                    },
                                },
                                { name: "no", class: "back-btn", onclick: () => {} },
                            ],
                        );
                    },
                },
                {
                    _disable:
                        pet.stats.is_dead || pet.lifeStage <
                        PetDefinition.LIFE_STAGE.adult,
                    name: App.translateText("Offspring with ...", { protectExactName: false }),
                    onclick: () => {
                        const canPreviewWith = (petDefinition) =>
                            !petDefinition.stats.is_player_family &&
                            petDefinition.lifeStage >=
                                PetDefinition.LIFE_STAGE.adult &&
                            App.petDefinition.lifeStage >=
                                PetDefinition.LIFE_STAGE.adult;
                        const filter = (friend) => {
                            const opposite = PocketPetOffline.oppositeGender(pet.stats.gender);
                            return !!opposite && canPreviewWith(friend) && friend.stats.gender === opposite;
                        };
                        if (pet.friends.length && !pet.friends.some(filter)) {
                            return App.displayPopup(words(pet.friends.some(canPreviewWith)
                                ? "None of your eligible friends meet the gender requirement for an offspring preview."
                                : "No friends meet the requirements for an offspring preview."));
                        }
                        const offspringViews = () => Array.isArray(pet.fortuneViews?.offspring) ? pet.fortuneViews.offspring : [];
                        const canReplayOffspring = (friendDef, sprite) => {
                            if (!friendDef.petId) return false;
                            const view = offspringViews().find((entry) => entry?.partnerId === friendDef.petId);
                            return !!view && view.sprite === (sprite ?? App.offspringShape(pet, friendDef));
                        };
                        App.handlers.open_friends_list((friendDef) => {
                            friendDef.petId ||= PocketPetOffline.newPetId();
                            const sprite = App.offspringShape(pet, friendDef);
                            const partnerId = friendDef.petId;
                            return offerPreview(
                                App.formatPetDialog`Do you want to see ${friendDef} and ${App.petDefinition}'s baby <b>offspring</b>?`,
                                {
                                    partner: friendDef,
                                    valid: () => checkCurrent() && pet.friends.includes(friendDef) && filter(friendDef) &&
                                        App.offspringShape(pet, friendDef) === sprite,
                                    read: () => canReplayOffspring(friendDef, sprite) ? [sprite] : null,
                                    draw: () => [sprite],
                                    remember: () => {
                                        pet.fortuneViews = {
                                            ...pet.fortuneViews,
                                            offspring: [...offspringViews().filter((view) => view?.partnerId !== partnerId), { partnerId, sprite }],
                                        };
                                    },
                                },
                            );
                        }, filter, undefined, (friendDef) =>
                            canReplayOffspring(friendDef) ? words("Free replay") : "",
                        );
                        return true;
                    },
                },
            ],
            backFn,
        );
    },
    change_evolution_fate: async function (pet, stage, canPresent = () => true, quotedPrice) {
        if (App.temp.replacingSave || App.temp.savingFortune || App.petDefinition !== pet ||
            pet.lifeStage !== stage || pet.stats.is_dead || !getSavedEvolutionPreview(pet, stage)) return;
        const previous = PocketPetOffline.evolutionFate(pet);
        const price = PocketPetOffline.evolutionFateChangePrice(previous);
        if (price === null || (quotedPrice !== undefined && quotedPrice !== price)) return;
        if (pet.stats.gold < price) {
            App.displayPopup(App.translateText("Don't have enough money!", { protectExactName: false }));
            return;
        }

        const replacement = PocketPetOffline.drawEvolutionFate(pet, stage, previous.changes + 1);
        const storedFate = pet.evolutionFate;
        App.temp.savingFortune = { pet, field: "evolutionFate", previous: storedFate, goldSpent: price, funGained: 0 };
        pet.stats.gold -= price;
        pet.evolutionFate = replacement;
        try {
            if (!await App.save(false, true)) throw Error("Evolution save unavailable");
        } catch {
            pet.stats.gold += price;
            pet.evolutionFate = storedFate;
            App.temp.lastSaved = App.time;
            if (canPresent()) App.displayPopup(App.translateText("Could not save the fate change.", { protectExactName: false }));
            return;
        } finally {
            App.temp.savingFortune = false;
        }
        if (canPresent() && App.petDefinition === pet && pet.lifeStage === stage && !pet.stats.is_dead) {
            App.closeAllDisplays();
            Activities.goToFortuneTeller(undefined, replacement.candidates);
        }
    },
    open_evolution_settings: function () {
        const words = (text) => App.translateText(text, { protectExactName: false });
        const preference = PocketPetOffline.evolutionPreference(App.settings);
        const label = (mode) => words(mode === "random" ? "Random evolution" : "Classic evolution");
        const display = App.displayList([
            { type: "text", name: `${words("Current pet")}<br><b>${label(App.petDefinition.evolutionMode)}</b>` },
            { type: "text", name: `${words("Next egg")}<br><b>${label(preference)}</b>` },
            ...["random", "classic"].map((mode) => ({
                name: `<span>${label(mode)}</span>`,
                _disable: preference === mode,
                onclick: () => App.displayConfirm(words("Takes effect from the next egg."), [
                    {
                        name: "yes",
                        onclick: () => {
                            App.settings.evolutionMode = mode;
                            App.save();
                            display.close();
                            App.handlers.open_evolution_settings();
                        },
                    },
                    { name: "no", class: "back-btn", onclick: () => {} },
                ]),
            })),
        ], null, words("Evolution rules"));
        return display;
    },
    show_onboarding: function () {
        const screenWrapper = document.querySelector(".screen-wrapper");
        const interval = setInterval(() => {
            if (!App.pet.stats.is_egg) {
                UI.show(document.querySelector(".tap-reminder"));
                const tapReminderRemoveHandler = () => {
                    UI.hide(document.querySelector(".tap-reminder"));
                    screenWrapper.removeEventListener(
                        "click",
                        tapReminderRemoveHandler,
                    );
                };
                screenWrapper.addEventListener(
                    "click",
                    tapReminderRemoveHandler,
                );
                clearInterval(interval);
            }
        }, 1000);
    },
    show_set_pet_name_dialog: function (text = "Name your new egg:") {
        const prompt = `<span>${App.petDefinition.getFullCSprite()}<br>${text}</span>`;
        const element = App.displayPrompt(
            prompt,
            [
                {
                    name: "set",
                    onclick: (value) => {
                        if (!value.trim()) return true;

                        const pet = App.pet.petDefinition;
                        if (value !== App.getPetDisplayName(pet)) {
                            pet.name = [...value].slice(0, 32).join("");
                            pet.nameOrigin = "player";
                            delete pet.nameParts;
                        }
                        if (App.pet.stats.is_egg && App.pet.stats.egg_hatch_at === null) {
                            App.pet.startEggIncubation();
                        }
                        App.save();
                        const popup = App.displayPopup(
                            '<span translate="no" style="white-space: pre-wrap; overflow-wrap: anywhere"></span>',
                        );
                        popup.querySelector("span").textContent =
                            App.translateText('Name set to "◆"').replace(
                                "◆",
                                () => App.getPetDisplayName(pet),
                            );
                    },
                },
            ],
            App.getPetDisplayName(App.pet.petDefinition),
        );
        const submit = element.querySelector(".buttons-container button");
        element.querySelector("input").addEventListener("keydown", (event) => {
            if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || event.repeat)
                return;
            event.preventDefault();
            submit.click();
        });
    },
    show_set_username_dialog: function () {
        App.displayPrompt(
            "Set your username",
            [
                {
                    name: "set",
                    onclick: (username) => {
                        username = username.trim();
                        if (!/^[\p{L}\p{Nd}][\p{L}\p{M}\p{Nd}]*$/u.test(username))
                            return App.displayPopup(
                                "Use letters or numbers in your username.",
                            );
                        if ([...username].length > 18)
                            return App.displayPopup(
                                "Your username cannot have more than 18 characters.",
                            );
                        App.userName = username;
                        App.save();
                        App.sendAnalytics("new_user", username);
                    },
                },
                {
                    name: "cancel",
                    class: "back-btn",
                    onclick: () => {},
                },
            ],
            App.userName ?? "",
        );
    },
    show_letter: function ({ headline, text, sender, onClose }) {
        const container = App.displayEmpty("letter");
        container.innerHTML = `
            <div class="flex flex-dir-col">
                <h1>${App.getIcon("envelope")}</h1>
                <h1>${headline}</h1>
                <span>${text}</span>
                <footer>${sender}</footer>
                <hr>
                <button style="margin: 10px; margin-top: 10px; flex: 1" class="generic-btn stylized back-btn">Ok</button>
            </div>
            `;
        const close = container.close;
        container.close = () => {};
        container.querySelector(".back-btn").onclick = () => {
            close();
            onClose?.();
        };
    },
    show_newspaper: function (headline, text) {
        if (!headline && !text) {
            [headline, text] = randomFromArray(
                App.definitions.mail.affirmations,
            );
        }

        const newsText = (copy) =>
            App.translateText(String(copy), { protectExactName: false });
        const salesDaySection = !App.isSalesDay()
            ? ""
            : `
                <div>
                    <b style="color: orangered;">${newsText("Discount Day!")}</b>
                    <br>
                    ${newsText("Local shops are slashing prices for today only. Don't miss out on huge savings! Check them out and save big!")}
                    <br><br><br>
                </div>
            `;

        const christmasSection = !App.isDuringChristmas()
            ? ""
            : `
                <div>
                    <b style="color: darkgreen;">${newsText("Happy Xmas!")}</b>
                    <br>
                    ${newsText("DayMail sends you warm holiday wishes and a joyous New Year!")}
                    <br><br>
                    <small>
                        ${newsText("During xmas, you'll receive 2x rewards from opening mission chests, so don't forget to check them out!")}
                    </small>
                    <br><br><br>
                </div>
            `;

        const container = App.displayEmpty("bg-white flex flex-dir-col");
        container.style = `background: repeating-linear-gradient(0deg, white 0px, white 11px, rgb(201, 201, 201) 10px, white 12px) local; backdrop-filter: blur(100px)`;
        container.innerHTML = `
            <img class="width-full" src="resources/img/misc/newspaper_header_01.png"></img>
            <div style="text-align: left;" class="inner-padding">
                ${christmasSection}
                ${salesDaySection}
                <b>${newsText(headline)}</b>
                <hr style="background: #0000003d; display: none">
                <br><br>
                <span>${newsText(text)}</span>
                <br>
                </div>
            <button style="margin: 10px; margin-top: 10px; flex: 1" class="generic-btn stylized back-btn news-close">Ok</button>
            <i style="position: absolute;top: 0;right: 0;padding: 10px;border-radius: 100%;width: 10px;height: 10px;display: inline-flex;align-items: center;justify-content: center;color: #000000;cursor: pointer;" class="fa-solid fa-times news-close"></i>
            `;

        [...container.querySelectorAll(".news-close")].forEach(
            (btn) => (btn.onclick = container.close),
        );
    },
    getJobPay: function (definition, { legacy = false } = {}) {
        const legacyPay = legacy ? definition.previousPayAmount : undefined;
        const base = legacyPay ?? definition.payAmount ?? 0;
        const hasSkillBonus =
            definition.keywords?.includes("skill-job") &&
            App.petDefinition.hasTrait("ambitious");
        return hasSkillBonus ? Math.round(base * 1.35) : base;
    },
    finalize_work: function (definition) {
        const shift = App.pet.stats.current_rabbit_hole;
        const matchingShift = shift?.name && shift.name === definition.name;
        const payAmount = matchingShift
            ? shift.agreedPay ?? App.handlers.getJobPay(definition, { legacy: true })
            : App.handlers.getJobPay(definition);
        let funLoss = random(25, 45);
        if (
            definition.keywords?.includes("skill-job") &&
            App.petDefinition.hasTrait("ambitious")
        ) {
            funLoss = Math.round(funLoss * 0.5);
        }
        App.pet.stats.gold += payAmount;
        App.pet.stats.current_fun -= funLoss;
        App.displayConfirm(
            ...GenericUIDef.singleConfirm(
                App.formatPetDialog`<div class="persona-avatar">${App.petDefinition.getCSprite(true)} ${App.petDefinition}</div> made $${String(payAmount)}!`,
            ),
        );
    },
    open_main_menu: function () {
        if (App.preventNextGameplayControl) {
            App.preventNextGameplayControl = false;
            return;
        }
        const runControlOverwrite = () => {
            if (!App.gameplayControlsOverwrite) return;
            if (App.gameplayControlsTriggerFeedback)
                App.playSound(`resources/sounds/ui_click_01.ogg`, true);
            App.gameplayControlsOverwrite();
            if (App.gameplayControlsTriggerFeedback) App.vibrate();
        };
        if (App.disableGameplayControls || App.settings.classicMainMenuUI) {
            return runControlOverwrite();
        }
        UI.lastClickedButton = null;
        App.playSound(`resources/sounds/ui_click_06.ogg`, true);
        App.vibrate();

        if (typeof App.temp.showStoragePersistentBadge === "undefined") {
            App.temp.showStoragePersistentBadge = !App.isStoragePersistent;
        }
        const settingsBadge = App.temp.showStoragePersistentBadge
            ? App.getBadge("", "red circle")
            : "";
        const renderingMainMenu = App.definitions.main_menu.map((item) => {
            if (item.id === "settings") {
                return {
                    ...item,
                    name: `${item.name} ${settingsBadge}`,
                    onclick: () => {
                        item.onclick();
                        App.temp.showStoragePersistentBadge = false;
                    },
                };
            }
            return item;
        });
        App.displayGrid([
            ...renderingMainMenu,
            {
                name: App.getIcon("arrow-left back-sound", true),
                class: "back-sound back-btn",
                onclick: () => {},
            },
        ]);
        return true;
    },
    open_care_menu: function () {
        App.displayList(
            [
                {
                    _mount: (me) => {
                        me.innerHTML = `Mission board ${Missions.hasUnclaimedRewards() ? App.getBadge("!") : ""}`;
                    },
                    name: "Mission board",
                    onclick: () => {
                        Missions.openMenu();
                        return true;
                    },
                },
                {
                    name: `Backyard`,
                    onclick: () => {
                        Activities.goToGarden();
                    },
                },
                {
                    name: `Garden`,
                    onclick: () => {
                        Activities.goToInnerGarden();
                    },
                },
                {
                    name: "Animals",
                    onclick: () => Activities.openAnimalsMenu(),
                },
                {
                    _ignore: !App.petDefinition.getParents(),
                    name: `stay with parents`,
                    onclick: () => {
                        const showIfUnavailable = (hour) => {
                            let message;
                            if (hour < App.constants.PARENT_DAYCARE_START) {
                                message = "The parents aren't home before 16:00.";
                            } else if (hour >= App.constants.PARENT_DAYCARE_END) {
                                message = "Drop-off has ended for today.";
                            } else {
                                return false;
                            }
                            App.displayConfirm(message, [{
                                name: App.translateText("Okay", { context: "daycare", protectExactName: false }),
                                onclick: () => {},
                            }]);
                            return true;
                        };
                        if (showIfUnavailable(new Date().getHours())) return true;

                        App.displayConfirm(
                            "Drop off your pet now for their parents to look after until 8:00 tomorrow morning",
                            [
                                {
                                    name: "yes",
                                    onclick: () => {
                                        const now = new Date();
                                        if (showIfUnavailable(now.getHours())) return;
                                        App.closeAllDisplays();
                                        Activities.stayAtParents(false, PocketPetOffline.daycarePickupAt(now));
                                        App.save();
                                    },
                                },
                                {
                                    name: "no",
                                    class: "back-btn",
                                    onclick: () => {},
                                },
                            ],
                        );

                        return true;
                    },
                },
            ],
            null,
            "Pet room",
        );
    },
    open_stuff_menu: function () {
        App.displayList(
            [
                {
                    name: `items`,
                    onclick: () => {
                        App.handlers.open_item_list();
                        return true;
                    },
                },
                {
                    name: App.translateText("accessories", { protectExactName: false }),
                    onclick: () => {
                        App.handlers.open_accessory_list();
                        return true;
                    },
                },
                {
                    name: `furniture`,
                    onclick: () => {
                        if (!App.isRoomFurnishable()) {
                            return App.displayConfirm(
                                `Your room came fully furnished.<br><br>Would you like to remove the default furniture set and customize it?`,
                                [
                                    {
                                        name: "yes",
                                        onclick: () => {
                                            App.closeAllDisplays();
                                            Activities.redecorRoom(() => {
                                                App.handlers.open_active_furniture_list();
                                            });
                                            App.scene.home.image =
                                                App.getFurnishableBackground(
                                                    App.scene.home.image,
                                                );
                                        },
                                    },
                                    {
                                        name: "no",
                                        onclick: () => {},
                                        class: "back-btn",
                                    },
                                ],
                            );
                        }
                        App.closeAllDisplays();
                        App.handlers.open_active_furniture_list();
                    },
                },
                {
                    name: `craft`,
                    onclick: () => {
                        App.handlers.open_craftables_list();
                        return true;
                    },
                },
                {
                    _ignore: !App.mods.length && !App.petDefinition.spriteSkin,
                    name: `change character ${App.getBadge("Modded")}`,
                    onclick: () => {
                        /* if(App.settings.automaticAging){
                            return App.displayPopup('Turn <b>Auto aging <span style="color: red;">off</span></b> in the gameplay settings to be able to use this feature.');
                        } */

                        const chars = [];
                        const addResourceChar = (resource, index) => {
                            chars.push({
                                def: new PetDefinition({
                                    sprite: resource.resId || resource.sprite,
                                }),
                                name: resource.name || `#${index}`,
                                src: resource.resId,
                            });
                        };
                        const changeCharacterSkin = (src) => {
                            Activities.getDressed(
                                () => {
                                    App.petDefinition.spriteSkin = src;
                                    App.petDefinition.prepareSprite();
                                    App.pet.recreateAsMainPet();
                                    App.save();
                                },
                                false,
                                true,
                            );
                        };

                        App.mods.forEach((mod) => {
                            mod.added_resources?.forEach(addResourceChar);
                        });

                        App.temp.convertedModAddedResources?.forEach(
                            addResourceChar,
                        );

                        const items = chars.map((char) => {
                            const isAgeCompatible =
                                char.def.lifeStage ===
                                App.petDefinition.lifeStage;
                            return {
                                _disable: !isAgeCompatible,
                                name: `
                                    ${char.def.getCSprite()} <span class="ellipsis">${char.name}</span>
                                    ${App.getBadge(char.def.getLifeStageLabel(), "neutral")}
                                `,
                                onclick: () => {
                                    return App.displayConfirm(
                                        ...GenericUIDef.binaryConfirm({
                                            text: `Are you sure you want to visually change your character? <br>${char.def.getFullCSprite()}`,
                                            onAccept: () => {
                                                changeCharacterSkin(char.src);
                                            },
                                        }),
                                    );
                                },
                            };
                        });

                        return App.displayList([
                            {
                                name: `Here you will be able to view and change into characters from your installed mods.<br><br><div style="color: red;">You can <b>change back any time</b>, but please <b class="blink">backup your save file</b> before continuing.</div>`,
                                type: "info",
                            },
                            {
                                _disable: !App.petDefinition.spriteSkin,
                                name: `
                                    ${App.petDefinition.getCSprite(false, App.petDefinition.sprite)} Change back
                                    ${App.getBadge(App.petDefinition.getLifeStageLabel(), "neutral")}
                                `,
                                class: "primary solid",
                                onclick: () => {
                                    return App.displayConfirm(
                                        ...GenericUIDef.binaryConfirm({
                                            text: `Are you sure you want to change back to your original character? <br>${App.petDefinition.getFullCSprite(App.petDefinition.sprite)}`,
                                            onAccept: () => {
                                                changeCharacterSkin(undefined);
                                            },
                                        }),
                                    );
                                },
                            },
                            ...items,
                        ]);
                    },
                },
            ],
            null,
            "Stuff",
        );
    },
    open_bathroom_menu: function () {
        App.displayList(
            [
                {
                    name: "bathe",
                    onclick: () => {
                        Activities.bathe();
                    },
                },
                {
                    name: "use toilet",
                    onclick: () => {
                        Activities.poop();
                    },
                },
                {
                    name: `brush teeth`,
                    onclick: () => {
                        Activities.brushTeeth();
                    },
                },
                {
                    name: "clean room",
                    onclick: () => {
                        App.handlers.clean();
                    },
                },
            ],
            null,
            "Cleaning",
        );
    },
    open_credits: function () {
        return App.displayList([
            {
                type: "text",
                name: `<small>developed by</small>
                    <br>
                    SamanDev
                    <small>
                        <a href="https://samandev.itch.io" target="_blank">itch</a>
                    </small>
                    `,
            },
            {
                type: "text",
                name: `<small>art by</small>
                        <br>
                        <div class="credit-author">
                            <a href="https://samandev.itch.io" target="_blank">
                                SamanDev
                            </a>
                        </div>
                        <div class="credit-author">
                            <a href="https://sa311.tumblr.com/post/163140958242/about-me" target="_blank">
                                Curlour
                            </a>
                            <small>(eternitchi)</small>
                        </div>
                        <div class="credit-author">
                            <a href="https://www.tiktok.com/@prion_sigma" target="_blank">
                                Prion Sigma
                            </a>
                        </div>
                        <div class="credit-author">
                            <a href="https://www.instagram.com/abysmdelirium" target="_blank">
                                abysmDelirium
                            </a>
                        </div>
                        <div class="credit-author">
                            gawkyToaster
                        </div>
                        <div class="credit-author">
                            <a href="https://www.artstation.com/pistispixel" target="_blank">
                                Piixel_Nun
                            </a>
                        </div>
                        <div class="credit-author">
                            <a href="https://bsky.app/profile/teddieursa.bsky.social" target="_blank">
                                Teddie
                            </a>
                        </div>
                        <div class="credit-author">
                            Thunderputz
                        </div>
                        <div class="credit-author">
                            <a href="https://vairasmythe.carrd.co/" target="_blank">
                                Vaira Smythe
                            </a>
                        </div>
                    `,
            },
            {
                type: "text",
                name: `<small>music/sfx by</small>
                        <br>
                        <div class="credit-author">
                            <a href="https://samandev.itch.io" target="_blank">
                                SamanDev
                            </a>
                        </div>
                        <div class="credit-author">
                            <a href="https://x.com/Eth_DNautiluss" target="_blank">
                                Eth-D'Nautiluss
                            </a>
                        </div>
                    `,
            },
        ]);
    },
    open_settings: function () {
        const words = (text) => App.translateText(text, { protectExactName: false });
        const ignoreFirstDivider = !(
            App.deferredInstallPrompt || !App.isOnItch
        );
        let resetting = false;
        const resetSave = async ({ petOnly = false } = {}) => {
            if (resetting) return false;
            resetting = true;
            const save = App.save;
            if (petOnly) App.save();
            App.save = () => {};
            const progress = App.displayPopup(words("resetting..."), App.INF);
            const store = window.idbKeyval;
            if (await (petOnly ? store.resetPet() : store.clear())) {
                PocketHost.host.restart();
            } else {
                App.save = save;
                progress.close();
                resetting = false;
            }
            return false;
        };

        const settings = App.displayList(
            [
                {
                    _ignore: App.isStoragePersistent,
                    name: `
                        <span>
                            Make sure to backup your progress regularly to prevent progress loses.
                        </span>
                        <div class="flex flex-dir-col mt-2">
                            <button id="emergency-backup" class="generic-btn stylized primary solid"> ${App.getIcon("download")} Backup </button>
                        </div>
                    `,
                    type: "info",
                    _mount: (e) => {
                        e.querySelector("#emergency-backup").onclick = (
                            evt,
                        ) => {
                            App.exportSaveCode();
                            App.isStoragePersistent = true;
                            evt.target.innerHTML = `${App.getIcon("check")} Exported!`;
                        };
                    },
                },
                {
                    _ignore: !App.isTester(),
                    name: `<span style="color:red;">devtools</span> ${App.getBadge("debug", "neutral")}`,
                    onclick: () => {
                        return App.displayList([
                            {
                                name: "eventshistory",
                                onclick: () => {
                                    const ui = UI.genericListContainer();
                                    const content = UI.empty();
                                    ui.scrollArea.appendChild(content);
                                    content.innerHTML = JSON.stringify(
                                        App.gameEventsHistory,
                                        null,
                                        2,
                                    );
                                    App.displayPopup(
                                        "array? " +
                                            Array.isArray(
                                                App.gameEventsHistory,
                                            ),
                                    );
                                    return true;
                                },
                            },
                            {
                                name: "user",
                                onclick: () => {
                                    const ui = UI.genericListContainer();
                                    const content = UI.empty();
                                    ui.scrollArea.appendChild(content);
                                    content.innerHTML = `${navigator.userAgent}`;
                                    return true;
                                },
                            },
                        ]);
                    },
                },
                {
                    name: `
                        ${App.getIcon("floppy-disk")}
                        <span class="flex flex-dir-col pointer-events-none">
                            <span>Manual Save</span>
                            <small style="font-size: x-small">auto-saves every ${App.constants.AUTO_SAVE_INTERVAL_SECS} secs</small>
                        </span>
                        `,
                    onclick: (me) => {
                        App.save();
                        me.disabled = true;
                        me.querySelector("span").textContent = words("Saved!");
                        return true;
                    },
                },
                {
                    name: "Set your username",
                    onclick: () => {
                        App.handlers.show_set_username_dialog();
                        return true;
                    },
                },
                {
                    _ignore: !App.deferredInstallPrompt,
                    name: "install app",
                    onclick: () => {
                        App.installAsPWA();
                        return true;
                    },
                },
                {
                    _ignore: true || !window?.Notification || !App.isTester(), // unused
                    _mount: (e) =>
                        (e.innerHTML = `notifications: <i>${App.settings.notifications ? "on" : "off"}</i>`),
                    name: `notifications`,
                    onclick: (btn) => {
                        if (App.settings.notifications) {
                            App.settings.notifications = false;
                            btn._mount();
                        } else {
                            Notification.requestPermission().then((result) => {
                                if (result === "granted") {
                                    App.settings.notifications = true;
                                }
                                btn._mount();
                            });
                        }

                        return true;
                    },
                },
                {
                    name: `save management`,
                    onclick: () => {
                        return App.displayList([
                            {
                                name: `<i class="fa-solid fa-download icon"></i> <label class="custom-file-upload"><input id="save-file" type="file"></input>${words("Import")}</label>`,
                                _mount: (element) => {
                                    const input =
                                        element.querySelector("#save-file");
                                    App.handleFileLoad(
                                        input,
                                        "readAsText",
                                        (data) => {
                                            App.importSaveCode(data);
                                            input.value = "";
                                            return true;
                                        },
                                    );
                                },
                                onclick: () => {
                                    return true;
                                },
                            },
                            {
                                name: `<i class="fa-solid fa-upload icon"></i> ${words("Export")}`,
                                onclick: () => App.exportSaveCode(),
                            },
                        ]);
                    },
                },
                {
                    // _ignore: !App.isTester(),
                    _ignore: App.isOnItch,
                    name: `mods`,
                    onclick: () => {
                        const display = App.displayList([
                            {
                                name: `
                                    <span>
                                        Please backup your save before installing mods.
                                    </span>
                                    <div class="flex flex-dir-col mt-2">
                                        <button id="emergency-backup" class="generic-btn stylized primary solid"> ${App.getIcon("download")} Backup </button>
                                    </div>
                                `,
                                type: "info",
                                _mount: (e) => {
                                    e.querySelector(
                                        "#emergency-backup",
                                    ).onclick = (evt) => {
                                        App.exportSaveCode();
                                        evt.target.innerHTML = `${App.getIcon("check")} Exported!`;
                                    };
                                },
                            },
                            {
                                name: '<label class="custom-file-upload"><input id="mod-file" type="file"></input>+ Add mod</label>',
                                onclick: (btn) => {
                                    return true;
                                },
                            },
                            {
                                name: `active mods (${App.mods.length})`,
                                onclick: () => {
                                    // App.displayPopup(JSON.stringify(App.mods, null, 2), 5000);
                                    if (!App.mods.length)
                                        return App.displayPopup(
                                            "No mods installed",
                                        );

                                    const activeModsList = App.displayList(
                                        App.mods.map((modInfo) => {
                                            return {
                                                name: modInfo.name,
                                                onclick: () => {
                                                    const modInfoScreen =
                                                        App.displayList([
                                                            {
                                                                name: `${modInfo.name} <br> <small style="font-size: small">by ${modInfo.author}</small>`,
                                                                type: "text",
                                                                solid: true,
                                                                bold: true,
                                                            },
                                                            {
                                                                _ignore:
                                                                    !modInfo.description,
                                                                name: modInfo.description,
                                                                type: "text",
                                                            },
                                                            {
                                                                name: "uninstall",
                                                                onclick: () => {
                                                                    App.displayConfirm(
                                                                        `Are you sure you want to uninstall <b>${modInfo.name}</b>?`,
                                                                        [
                                                                            {
                                                                                name: "yes",
                                                                                onclick:
                                                                                    () => {
                                                                                        App.mods.splice(
                                                                                            App.mods.indexOf(
                                                                                                modInfo,
                                                                                            ),
                                                                                            1,
                                                                                        );
                                                                                        App.save();
                                                                                        App.sendAnalytics(
                                                                                            "mod_uninstall",
                                                                                            modInfo.name,
                                                                                        );
                                                                                        App.displayPopup(
                                                                                            `<b>${modInfo.name}</b> uninstalled successfully, refreshing...`,
                                                                                            null,
                                                                                            () =>
                                                                                                location.reload(),
                                                                                        );
                                                                                    },
                                                                            },
                                                                            {
                                                                                name: "no",
                                                                                class: "back-btn",
                                                                                onclick:
                                                                                    () => {},
                                                                            },
                                                                        ],
                                                                    );
                                                                    return true;
                                                                },
                                                            },
                                                        ]);
                                                    return true;
                                                },
                                            };
                                        }),
                                    );

                                    return true;
                                },
                            },
                            {
                                name: "installing / uninstalling mods will refresh the game.",
                                type: "info",
                            },
                        ]);

                        App.handleFileLoad(
                            display.querySelector("#mod-file"),
                            "readAsText",
                            (data) => {
                                try {
                                    const json = JSON.parse(data);

                                    if (!json.name) {
                                        throw "Invalid";
                                    }

                                    const duplicateIndex = App.mods.findIndex(
                                        ({ id }) => id == json.id,
                                    );
                                    if (duplicateIndex != -1) {
                                        App.mods[duplicateIndex] = json;
                                        App.sendAnalytics(
                                            "mod_update",
                                            json.name,
                                        );
                                        App.displayPopup(
                                            `<b>${json.name}</b> updated! <br><br> refreshing...`,
                                            2000,
                                            () => {
                                                location.reload();
                                            },
                                        );
                                    } else {
                                        App.mods.push(json);
                                        App.sendAnalytics(
                                            "mod_install",
                                            json.name,
                                        );
                                        App.displayPopup(
                                            `<b>${json.name}</b> installed! <br><br> refreshing...`,
                                            2000,
                                            () => {
                                                location.reload();
                                            },
                                        );
                                    }
                                    App.save();
                                } catch (e) {
                                    console.log(e);
                                    App.displayPopup(
                                        `Something went wrong, Invalid package: ${e}`,
                                    );
                                }
                            },
                        );

                        return true;
                    },
                },
                { type: "separator", _ignore: ignoreFirstDivider },
                {
                    name: `gameplay settings`,
                    hideInEmbedded: true,
                    onclick: () => {
                        const getStateIcon = (state) => {
                            const className = state
                                ? "option on"
                                : "option off";
                            return `<div class="${className}"></div>`;
                        };

                        return App.displayList([
                            {
                                name: `Sleeping Hours`,
                                onclick: (e) => {
                                    const list = UI.genericListContainer();
                                    const content = UI.empty();

                                    content.innerHTML = `
                                        <div class="inner-padding b-radius-10 surface-stylized">
                                            <div class="inline-flex-between width-full items-center">
                                                <button id="subtract" class="generic-btn stylized primary solid"> <i class="fa-solid fa-minus"></i> </button>
                                                <div style="font-size: medium">
                                                    <b id="amount">${App.settings.sleepingHoursOffset}</b>
                                                </div>
                                                <button id="add" class="generic-btn stylized"> <i class="fa-solid fa-plus"></i> </button>
                                            </div>
                                        </div>

                                        <div id="info" class="inner-padding b-radius-10 solid-surface-stylized">
                                        </div>
                                    `;

                                    const amount =
                                        content.querySelector("#amount");
                                    const info = content.querySelector("#info");
                                    const updateUI = () => {
                                        amount.textContent =
                                            App.settings.sleepingHoursOffset;
                                        const startTime =
                                                App.constants.SLEEP_START +
                                                App.settings
                                                    .sleepingHoursOffset,
                                            endTime =
                                                App.constants.SLEEP_END +
                                                App.settings
                                                    .sleepingHoursOffset;
                                        const rangeStyle = `display: flex;justify-content: space-between;`;
                                        info.innerHTML = `
                                            sleeping
                                            <br>
                                            <b>
                                                <div style="${rangeStyle}">
                                                    from <div>${App.clampWithin24HourFormat(startTime)}:00</div>
                                                </div>
                                                <div style="${rangeStyle}">
                                                    to <div>${App.clampWithin24HourFormat(endTime)}:00</div>
                                                </div>
                                            </b>
                                        `;
                                    };
                                    const updateOffset = (amount) => {
                                        App.settings.sleepingHoursOffset =
                                            clamp(
                                                App.settings
                                                    .sleepingHoursOffset +
                                                    amount,
                                                -24,
                                                24,
                                            );
                                        updateUI();
                                        App.applySky();
                                    };
                                    content.querySelector("#add").onclick =
                                        () => updateOffset(1);
                                    content.querySelector("#subtract").onclick =
                                        () => updateOffset(-1);
                                    updateUI();

                                    list.scrollArea.appendChild(content);
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `${getStateIcon(App.settings.automaticAging)} Auto aging: <i>${App.settings.automaticAging ? "On" : "Off"}</i>`),
                                onclick: (e) => {
                                    if (!App.settings.automaticAging) {
                                        App.displayConfirm(
                                            `Are you sure? This will make your pets automatically age up after a certain amount of time`,
                                            [
                                                {
                                                    name: "yes",
                                                    onclick: () => {
                                                        App.settings.automaticAging = true;
                                                        App.displayPopup(
                                                            `Automatic aging turned on`,
                                                        );
                                                        e._mount();
                                                        App.save();
                                                    },
                                                },
                                                {
                                                    name: "no",
                                                    class: "back-btn",
                                                    onclick: () => {},
                                                },
                                            ],
                                        );
                                    } else {
                                        App.settings.automaticAging = false;
                                        App.displayPopup(
                                            `Automatic aging turned off`,
                                        );
                                        App.save();
                                    }
                                    e._mount();
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `${getStateIcon(App.settings.season)} Season: <i>${App.settings.season}</i>`),
                                onclick: (e) => {
                                    const possibleOptions = [
                                        "auto",
                                        "spring",
                                        "summer",
                                        "autumn",
                                        "winter",
                                    ];
                                    const currentSettingIndex =
                                        possibleOptions.indexOf(
                                            App.settings.season,
                                        );
                                    App.settings.season =
                                        possibleOptions[
                                            (currentSettingIndex + 1) %
                                                possibleOptions.length
                                        ];
                                    App.applySettings();
                                    e._mount();
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `${getStateIcon(App.settings.showWantName)} show want name: <i>${App.settings.showWantName ? "On" : "Off"}</i>`),
                                onclick: (item) => {
                                    App.settings.showWantName =
                                        !App.settings.showWantName;
                                    App.applySettings();
                                    item._mount();
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `${getStateIcon(App.settings.genderedPets)} gendered pets: <i>${App.settings.genderedPets ? "On" : "Off"}</i>`),
                                onclick: (item) => {
                                    App.settings.genderedPets =
                                        !App.settings.genderedPets;
                                    App.save();
                                    item._mount();
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `
                                ${getStateIcon(App.settings.skillsAffectingEvolution)}
                                <div class="overflow-hidden flex">
                                    <div class="marquee">
                                        skills affecting evolution: <i>${App.settings.skillsAffectingEvolution ? "On" : "Off"}</i>
                                    </div>
                                </div>
                                `),
                                onclick: (item) => {
                                    App.settings.skillsAffectingEvolution =
                                        !App.settings.skillsAffectingEvolution;
                                    item._mount();
                                    return true;
                                },
                            },
                        ]);
                    },
                },
                {
                    name: `<span>${App.translateText("Evolution rules", { protectExactName: false })}</span>`,
                    onclick: () => App.handlers.open_evolution_settings(),
                },
                {
                    name: `system settings`,
                    onclick: () => {
                        App.displayList([
                            {
                                name: `sound fx: <i>${App.settings.playSound ? "on" : "off"}</i>`,
                                onclick: (item) => {
                                    App.settings.playSound =
                                        !App.settings.playSound;
                                    item.innerHTML = `sound fx: <i>${App.settings.playSound ? "on" : "off"}</i>`;
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `bg music: <i>${App.settings.playMusic ? "on" : "off"}</i>`),
                                onclick: (item) => {
                                    App.settings.playMusic =
                                        !App.settings.playMusic;
                                    item._mount();
                                    return true;
                                },
                            },
                            {
                                name: `vibration: <i>${App.settings.vibrate ? "on" : "off"}</i>`,
                                hideInEmbedded: true,
                                onclick: (item) => {
                                    App.settings.vibrate =
                                        !App.settings.vibrate;
                                    item.innerHTML = `vibration: <i>${App.settings.vibrate ? "on" : "off"}</i>`;
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `classic menu: <i>${App.settings.classicMainMenuUI ? "on" : "off"}</i>`),
                                onclick: (item) => {
                                    App.settings.classicMainMenuUI =
                                        !App.settings.classicMainMenuUI;
                                    item._mount();
                                    App.applySettings();
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `tap effects: <i>${App.settings.tapEffect ? "on" : "off"}</i>`),
                                onclick: (item) => {
                                    App.settings.tapEffect =
                                        !App.settings.tapEffect;
                                    item._mount();
                                    return true;
                                },
                            },
                            {
                                name: `back color`,
                                hideInEmbedded: true,
                                onclick: () => {
                                    App.displayList([
                                        {
                                            name: `<input type="color" value="${App.settings.backgroundColor}" id="background-color-picker"></input>`,
                                            onclick: () => {
                                                return true;
                                            },
                                        },
                                        {
                                            name: "apply",
                                            onclick: () => {
                                                let colorPicker =
                                                    document.querySelector(
                                                        "#background-color-picker",
                                                    );
                                                App.settings.backgroundColor =
                                                    colorPicker.value;
                                                App.applySettings();
                                                return true;
                                            },
                                        },
                                        {
                                            name: "reset",
                                            onclick: () => {
                                                let colorPicker =
                                                    document.querySelector(
                                                        "#background-color-picker",
                                                    );
                                                colorPicker.value = "#FFDEAD";
                                                App.settings.backgroundColor =
                                                    colorPicker.value;
                                                App.applySettings();
                                                return true;
                                            },
                                        },
                                    ]);
                                    return true;
                                },
                            },
                            {
                                hideInEmbedded: true,
                                _mount: (btn) => {
                                    const hasNew =
                                        App.definitions.background_pattern.some(
                                            (entry) => {
                                                const isUnlocked =
                                                    entry.unlockKey
                                                        ? App.getRecord(
                                                              entry.unlockKey,
                                                          )
                                                        : true;
                                                return (
                                                    entry.isNew && isUnlocked
                                                );
                                            },
                                        );
                                    btn.innerHTML = `back pattern ${hasNew ? App.getBadge("new!") : ""}`;
                                },
                                onclick: () => {
                                    App.handlers.open_background_pattern_list();
                                    return true;
                                },
                            },
                            {
                                hideInEmbedded: true,
                                _mount: (btn) => {
                                    const hasNew = Object.keys(
                                        App.definitions.decoration_overlay,
                                    )
                                        .map(
                                            (key) =>
                                                App.definitions
                                                    .decoration_overlay[key],
                                        )
                                        .some((def) => def.isNew);
                                    btn.innerHTML = `<span class="overflow-hidden ellipsis">decoration overlay</span> ${hasNew ? App.getBadge("new!") : ""}`;
                                },
                                onclick: () => {
                                    App.handlers.open_decoration_overlay_list();
                                    return true;
                                },
                            },
                            {
                                name: "+ view size",
                                onclick: () => {
                                    App.settings.screenSize += 0.1;
                                    App.applySettings();
                                    return true;
                                },
                            },
                            {
                                name: "- view size",
                                onclick: () => {
                                    App.settings.screenSize -= 0.1;
                                    App.applySettings();
                                    return true;
                                },
                            },
                            {
                                name: "reset view size",
                                onclick: () => {
                                    App.settings.screenSize = 1;
                                    App.applySettings();
                                    return true;
                                },
                            },
                        ]);
                        return true;
                    },
                },
                {
                    name: App.translateText("Change Theme", { protectExactName: false }),
                    onclick: () => {
                        const newThemes = [];
                        return App.displayList(
                            [...App.definitions.themes]
                                .sort(
                                    (a, b) =>
                                        newThemes.includes(b) -
                                        newThemes.includes(a),
                                )
                                .map((themeName) => {
                                    const label = App.translateText(
                                        themeName.replace("color ", ""),
                                        { protectExactName: false },
                                    );
                                    return {
                                        name: `${label} ${newThemes.includes(themeName) ? App.getBadge("new!") : ""}`,
                                        // class: `theme-${themeName}`,
                                        onclick: () => {
                                            App.settings.theme = themeName;
                                            App.applySettings();
                                            return true;
                                        },
                                    };
                                }),
                        );
                    },
                },
                {
                    name: `Shell Settings`,
                    onclick: () => {
                        // App.handlers.open_shell_background_list();
                        // return true;

                        App.displayList([
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `display shell: <i>${App.settings.displayShell ? App.getIcon("eye") : App.getIcon("eye-slash")}</i>`),
                                onclick: (item) => {
                                    App.settings.displayShell =
                                        !App.settings.displayShell;
                                    App.applySettings();
                                    item._mount();
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `shell button: <i>${App.settings.displayShellButtons ? App.getIcon("eye") : App.getIcon("eye-slash")}</i>`),
                                onclick: (item) => {
                                    App.settings.displayShellButtons =
                                        !App.settings.displayShellButtons;
                                    App.applySettings();
                                    item._mount();
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `shell logo: <i>${App.settings.displayShellLogo ? App.getIcon("eye") : App.getIcon("eye-slash")}</i>`),
                                onclick: (item) => {
                                    App.settings.displayShellLogo =
                                        !App.settings.displayShellLogo;
                                    App.applySettings();
                                    item._mount();
                                    return true;
                                },
                            },
                            {
                                name: `+ shell size`,
                                onclick: () => {
                                    App.settings.shellAdditionalSize += 0.1;
                                    App.applySettings();
                                    return true;
                                },
                            },
                            {
                                name: `- shell size`,
                                onclick: () => {
                                    App.settings.shellAdditionalSize -= 0.1;
                                    App.applySettings();
                                    return true;
                                },
                            },
                            {
                                name: `reset shell size`,
                                onclick: () => {
                                    App.settings.shellAdditionalSize = 0;
                                    App.applySettings();
                                    return true;
                                },
                            },
                            {
                                _mount: (e) =>
                                    (e.innerHTML = `shell shape: <i>${App.settings.shellShape}</i>`),
                                onclick: (item) => {
                                    App.settings.shellShape++;
                                    if (
                                        App.settings.shellShape >
                                        App.constants.MAX_SHELL_SHAPES
                                    ) {
                                        App.settings.shellShape = 1;
                                    }
                                    App.applySettings();
                                    item._mount();
                                    return true;
                                },
                            },
                            {
                                _mount: (e) => {
                                    const hasNew =
                                        App.definitions.shell_background.some(
                                            (entry) => {
                                                const isUnlocked =
                                                    entry.unlockKey
                                                        ? App.getRecord(
                                                              entry.unlockKey,
                                                          )
                                                        : true;
                                                return (
                                                    entry.isNew && isUnlocked
                                                );
                                            },
                                        );
                                    e.innerHTML = `change shell ${hasNew ? App.getBadge("new!") : ""}`;
                                },
                                onclick: () => {
                                    App.handlers.open_shell_background_list();
                                    return true;
                                },
                            },
                            {
                                name: "custom shell",
                                onclick: () => {
                                    let display = App.displayList([
                                        {
                                            name: `<label class="custom-file-upload"><input id="shell-image-file" type="file"></input>Browse</label>`,
                                            onclick: (btn) => {
                                                // btn.querySelector('label').click();
                                                return true;
                                            },
                                        },
                                        {
                                            name: "enter url",
                                            onclick: () => {
                                                App.displayPrompt(
                                                    `Enter URL:`,
                                                    [
                                                        {
                                                            name: "set",
                                                            onclick: (url) => {
                                                                let res =
                                                                    App.setShellBackground(
                                                                        url,
                                                                    );
                                                                if (res)
                                                                    App.displayPopup(
                                                                        "Shell background set",
                                                                    );
                                                                return true;
                                                            },
                                                        },
                                                        {
                                                            name: "cancel",
                                                            class: "back-btn",
                                                            onclick: () => {},
                                                        },
                                                    ],
                                                );
                                                return true;
                                            },
                                        },
                                        {
                                            _ignore: !App.isTester,
                                            name: "from clipboard",
                                            onclick: async () => {
                                                try {
                                                    const clipboardItems =
                                                        await navigator.clipboard.read();

                                                    const item =
                                                        clipboardItems[0];
                                                    const type = item.types[0];
                                                    const blob =
                                                        await item.getType(
                                                            type,
                                                        );

                                                    const reader =
                                                        new FileReader();
                                                    reader.onload = (event) => {
                                                        App.setShellBackground(
                                                            event.target.result,
                                                        );
                                                    };
                                                    reader.readAsDataURL(blob);
                                                } catch (e) {
                                                    console.error(e);
                                                }
                                            },
                                        },
                                    ]);

                                    App.handleFileLoad(
                                        display.querySelector(
                                            "#shell-image-file",
                                        ),
                                        "readAsDataURL",
                                        async (data) => {
                                            const downscaledData =
                                                await downscaleImage(
                                                    data,
                                                    768,
                                                    768,
                                                    0.5,
                                                );
                                            let res =
                                                App.setShellBackground(
                                                    downscaledData,
                                                );
                                            if (res)
                                                App.displayPopup(
                                                    "Shell background set",
                                                );
                                            return true;
                                        },
                                    );

                                    return true;
                                },
                            },
                        ]);

                        return true;
                    },
                },
                {
                    name: "input code",
                    onclick: () => {
                        App.displayPrompt(`Enter code:`, [
                            {
                                name: "set",
                                onclick: (value) => {
                                    App.handleInputCode(value);
                                    return false;
                                },
                            },
                            {
                                name: "cancel",
                                class: "back-btn",
                                onclick: () => {},
                            },
                        ]);
                        return true;
                    },
                },
                { type: "separator" },
                {
                    name: "reset pet data",
                    onclick: () => {
                        App.displayConfirm(
                            "Are you sure you want to delete your saved pet?",
                            [
                                {
                                    name: "yes (delete)",
                                    onclick: () => resetSave({ petOnly: true }),
                                },
                                {
                                    name: "no",
                                    class: "back-btn",
                                    onclick: () => {},
                                },
                            ],
                        );
                        return true;
                    },
                },
                {
                    name: "factory reset",
                    onclick: () => {
                        App.displayConfirm(
                            "Are you sure you want to completely delete your data? This will clear your pets, achievements, and other game data.",
                            [
                                {
                                    name: "yes",
                                    onclick: () => {
                                        App.displayConfirm(
                                            "Are you sure? There is no way to revert this.",
                                            [
                                                {
                                                    name: "yes (delete)",
                                                    onclick: () => resetSave(),
                                                },
                                                {
                                                    name: "no",
                                                    class: "back-btn",
                                                    onclick: () => {},
                                                },
                                            ],
                                        );
                                    },
                                },
                                {
                                    name: "no",
                                    class: "back-btn",
                                    onclick: () => {},
                                },
                            ],
                        );
                        return true;
                    },
                },
                { type: "separator" },
                {
                    name: "credits",
                    onclick: () => App.handlers.open_credits(),
                },
                { type: "separator" },
                {
                    _disable: true,
                    name: `Version ${VERSION || "???"}`,
                    onclick: () => {
                        return true;
                    },
                },
            ],
            null,
            "Settings",
        );
    },
    open_stats: function () {
        const evolutionBranch = PocketPetOffline.evolutionBranch(App.petDefinition, App.settings, {
            stage: App.petDefinition.lifeStage,
        });
        const { ratings } = PocketPetOffline.skills;
        const evolutionMark = (skill) =>
            ratings[skill] === evolutionBranch
                ? '<span class="pocket-evolution-mark" role="img" aria-label="Current evolution branch" title="Current evolution branch"></span>'
                : "";
        const getCareRatingIcons = (
            current = App.pet.stats.current_care,
            max = App.pet.stats.max_care,
            sizePx,
        ) => {
            return new Array(max)
                .fill("")
                .map((_, i) => {
                    const style =
                        i >= current
                            ? "opacity: 0.5; filter:grayscale();"
                            : "filter:hue-rotate(310deg);";
                    const finalStyle = `${style} ${sizePx ? `width: ${sizePx}px;` : ""}`;
                    return `<img style="margin-top: 2px; ${finalStyle}" src="resources/img/misc/star_01.png"></img>`;
                })
                .join(" ");
        };

        const list = UI.genericListContainer(null, "stats");
        const content = UI.empty();
        content.innerHTML = `
            <div class="tabs pocket-status-tabs">
                <div class="tab-titles">
                    <button for="tab-1" class="tab-title">${App.getIcon("bar-chart", true)}</button>
                    <button for="tab-2" class="tab-title">${App.getIcon("star", true)}</button>
                </div>
                <div class="tab-contents">
                    <div id="tab-1" class="tab">
                        <div class="tab-content">
                            <div class="pocket-status-summary">
                                <div class="relative flex flex-dir-row align-center flex-gap-1">
                                    <div class="stats-label">Money</div>
                                    <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("special:gold", true)}</b>
                                    <b>$${Math.floor(App.pet.stats.gold)}</b>
                                </div>
                                <div class="relative flex flex-dir-row align-center flex-gap-1">
                                    <div class="stats-label">Hunger</div>
                                    <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("special:food", true)}</b>
                                    ${App.createProgressbar((App.pet.stats.current_hunger / App.pet.stats.max_hunger) * 100).node.outerHTML}
                                </div>
                                <div class="relative flex flex-dir-row align-center flex-gap-1">
                                    <div class="stats-label">Fun</div>
                                    <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("special:fun", true)}</b>
                                    ${App.createProgressbar((App.pet.stats.current_fun / App.pet.stats.max_fun) * 100).node.outerHTML}
                                </div>
                                <div class="relative flex flex-dir-row align-center flex-gap-1">
                                    <div class="stats-label">Sleep level</div>
                                    <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("special:sleep", true)}</b>
                                    ${App.createProgressbar((App.pet.stats.current_sleep / App.pet.stats.max_sleep) * 100).node.outerHTML}
                                </div>
                                <div class="relative flex flex-dir-row align-center flex-gap-1">
                                    <div class="stats-label">Discipline level</div>
                                    <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("special:discipline", true)}</b>
                                    ${App.createProgressbar((App.pet.stats.current_discipline / App.pet.stats.max_discipline) * 100).node.outerHTML}
                                </div>
                            </div>
                            <section class="pocket-status-care">
                                <h2>Pet care</h2>
                                <div class="pocket-status-care-row">
                                    <button type="button" class="generic-btn stylized mute" data-care-action="pet">Pet the pet</button>
                                    <button type="button" class="generic-btn stylized mute" data-care-action="sleep">
                                        <span>sleep</span>
                                        ${App.isSleepHour() ? App.getBadge('<span><i class="fa-solid fa-moon"></i> <small>bedtime!</small></span>', "night") : ""}
                                    </button>
                                </div>
                                <div class="pocket-status-discipline in-list-container" role="group" aria-label="Discipline">
                                    <span>${App.getGenericCSprite(1, "resources/img/misc/misbehaving_01.png", { cellSize: 9, rows: 1 }, "x2 opacity-half")} Discipline</span>
                                    <div class="pocket-status-care-row">
                                        <button type="button" class="generic-btn stylized mute" aria-label="Praise" data-care-action="praise">
                                            ${App.getIcon("face-laugh-beam")}${App.getIcon("thumbs-up", true)}
                                        </button>
                                        <button type="button" class="generic-btn stylized mute ${App.pet.stats.is_misbehaving ? "attention" : ""}" aria-label="Scold" data-care-action="scold">
                                            ${App.getIcon("face-angry")}${App.getIcon(`thumbs-down ${App.pet.stats.is_misbehaving ? "fa-shake" : ""}`, true)}
                                        </button>
                                    </div>
                                </div>
                                <button type="button" class="generic-btn stylized mute pocket-status-wish" data-care-action="wish">
                                    <span>current want</span>
                                </button>
                            </section>
                        </div>
                    </div>
                    <div id="tab-2" class="tab">
                        <div class="tab-content">
                            <div class="pocket-status-summary pocket-skill-stats">
                                <div class="relative flex flex-dir-row align-center flex-gap-1">
                                    <div class="stats-label">Expression${evolutionMark("expression")}</div>
                                    <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("special:expression", true)}</b>
                                    ${App.createProgressbar((App.pet.stats.current_expression / 100) * 100).node.outerHTML}
                                </div>
                                <div class="relative flex flex-dir-row align-center flex-gap-1">
                                    <div class="stats-label">Logic${evolutionMark("logic")}</div>
                                    <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("special:logic", true)}</b>
                                    ${App.createProgressbar((App.pet.stats.current_logic / 100) * 100).node.outerHTML}
                                </div>
                                <div class="relative flex flex-dir-row align-center flex-gap-1">
                                    <div class="stats-label">Endurance${evolutionMark("endurance")}</div>
                                    <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("special:endurance", true)}</b>
                                    ${App.createProgressbar((App.pet.stats.current_endurance / 100) * 100).node.outerHTML}
                                </div>
                                <div class="flex flex-dir-row align-center">
                                    <div class="stats-label">CARE:</div>
                                    <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("heart", true)}</b>
                                    <div class="pocket-status-stars" role="img" aria-label="${App.pet.stats.current_care} / ${App.pet.stats.max_care}">${getCareRatingIcons()}</div>
                                </div>
                            </div>
                            <div class="inner-padding b-radius-10 uppercase list-text surface-stylized ${!App.settings.skillsAffectingEvolution ? "hidden" : ""}">
                                <small>
                                    <i class="fa-solid fa-info-circle"></i>
                                    High enough skills will override care ratings above 1 when evolving.
                                    <hr>
                                    <div>
                                        <span class="flex-between items-center no-width-children"> ${getCareRatingIcons(1, undefined, 16)} ➜ ${App.getIcon("special:endurance")} </span>
                                        <span class="flex-between items-center no-width-children"> ${getCareRatingIcons(2, undefined, 16)} ➜ ${App.getIcon("special:logic")} </span>
                                        <span class="flex-between items-center no-width-children"> ${getCareRatingIcons(3, undefined, 16)} ➜ ${App.getIcon("special:expression")} </span>
                                    </div>
                                </small>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            `;
        const wish = content.querySelector('[data-care-action="wish"]');
        wish.disabled = !App.pet.stats.current_want.type;
        if (!wish.disabled) content.querySelector(".pocket-status-discipline").before(wish);

        const careActions = {
            pet: () => App.displayPopup(
                `Slide your finger across screen to pet<br><br>Stop sliding for a few seconds to stop petting`,
                3200,
                () => Activities.pet(),
            ),
            sleep: () => App.handlers.sleep(),
            praise: () => App.pet.praise(),
            scold: () => {
                App.pet.scold();
                if (App.pet.stats.is_misbehaving) {
                    App.toggleGameplayControls(false);
                    setTimeout(() => {
                        App.toggleGameplayControls(true);
                        App.handlers.open_stats_menu();
                        App.handlers.open_stats();
                    }, 2000);
                }
            },
            wish: () => App.pet.showCurrentWant(App.settings.showWantName),
        };
        for (const button of content.querySelectorAll("[data-care-action]")) {
            button.onclick = () => {
                App.playSound("resources/sounds/ui_click_01.ogg", true);
                App.closeAllDisplays();
                careActions[button.dataset.careAction]();
            };
        }
        App.initTab(content);
        list.scrollArea.appendChild(content);
    },
    open_food_stats: function (foodName) {
        const food = App.definitions.food[foodName];

        if (!food) return false;

        /* bugs out with negative values */

        const label = App.translateText(foodName, { protectExactName: false });
        const list = UI.genericListContainer(null, label);
        const content = UI.empty();
        content.innerHTML = `
            <div class="inner-padding b-radius-10 m surface-stylized">
                <div style="margin-bottom: 16px">
                    <small>Replenish rates for different stats:</small>
                </div>
                <div>
                    <b>HUNGER:</b> ${App.createProgressbar(food.hunger_replenish || (0 / App.pet.stats.max_hunger) * 100).node.outerHTML}
                </div>
                <div>
                    <b>SLEEP:</b> ${App.createProgressbar(food.sleep_replenish || (0 / App.pet.stats.max_sleep) * 100).node.outerHTML}
                </div>
                <div>
                    <b>FUN:</b> ${App.createProgressbar(food.fun_replenish || (0 / App.pet.stats.max_fun) * 100).node.outerHTML}
                </div>
                <div>
                    <b>HEALTH:</b> ${App.createProgressbar(food.health_replenish || (0 / App.pet.stats.max_health) * 100).node.outerHTML}
                </div>
            </div>
            `;
        list.scrollArea.appendChild(content);
        list.style.zIndex = 5;
    },
    add_active_pet_to_collection: function (char = App.petDefinition.sprite) {
        const eventId = `${App.constants.CHAR_UNLOCK_PREFIX}_${PetDefinition.getCharCode(char)}`;
        App.addEvent(eventId);
    },
    open_character_collection: function () {
        App.handlers.add_active_pet_to_collection();

        const unlockedCharacters = [];
        const lockedCharacters = [];
        const allCharacters = ALL_PLAYABLE_CHARACTERS;
        for (const char of allCharacters) {
            const charCode = PetDefinition.getCharCode(char);
            const isUnlocked = App.getEvent(
                `${App.constants.CHAR_UNLOCK_PREFIX}_${charCode}`,
            );
            const group = isUnlocked ? unlockedCharacters : lockedCharacters;
            group.push({
                componentType: "div",
                className: `collection__char ${!isUnlocked ? "locked" : ""}`,
                innerHTML: PetDefinition.generateFullCSprite(char),
                onclick: ({ target }) => {
                    if (!App.isTester()) return;
                    target.classList.remove("locked");
                },
                ondblclick: () => {
                    if (!App.isTester()) return;

                    const question = App.translateText("Set this as main character?", {
                        protectExactName: false,
                    });
                    if (confirm(question)) {
                        App.petDefinition.sprite = char;
                        App.save();
                        setTimeout(() => window.location.reload(), 1000);
                    }
                },
            });
        }

        const list = UI.genericListContainer(
            null,
            `(${unlockedCharacters.length}/${allCharacters.length})`,
        );
        const content = UI.empty();
        content.classList.add("collection__container");
        list.scrollArea.appendChild(content);
        for (const def of [...unlockedCharacters, ...lockedCharacters]) {
            UI.create({ ...def, parent: content });
        }

        App.sendAnalytics("opened_character_collection");
    },
    open_family_tree: function (petDefinition, usePastTense) {
        if (!petDefinition) petDefinition = App.petDefinition;

        // populating family tree for the first time
        // for backwards compatibility
        if (!petDefinition.family.length) {
            const parents = petDefinition.getParents();
            if (parents?.length == 2) {
                petDefinition.family = [
                    parents.map((parent) => App.minimalizePetDef(parent)),
                ];
            }
        }

        if (!petDefinition.family.length && !usePastTense) {
            return App.displayPopup(
                App.formatPetDialog`${petDefinition} is the pioneer of the family!<br> come back when your family has grown!`,
            );
        }

        const list = UI.genericListContainer();
        const content = UI.empty();

        const oldestAncestor = petDefinition.family.length
            ? petDefinition.family[0][0]
            : petDefinition;

        const infoPanelContent = usePastTense
            ? `
                        This family began on
                        <br>
                        <b>${moment(oldestAncestor.birthday).format("MMMM DD YYYY")}</b>
                        <br>
                        and ran for
                        <br>
                        <b>${petDefinition.family.length + 1} generations</b>
                    `
            : `
                        This family has been running for
                        <br>
                        <b>${petDefinition.family.length + 1} generations</b>
                        <br>
                        since
                        <br>
                        <b>${moment(oldestAncestor.birthday).fromNow()}</b>
                    `;

        content.innerHTML = `
                <div class="b-radius-10 m surface-stylized flex-center height-auto inner-padding">
                    ${petDefinition.family
                        .map((partners, i) => {
                            const [a, b] = partners;

                            return `
                                <div data-fb-focusable class="family-tree__partners-container">
                                    <div class="family-tree__gen-badge">${i + 1}</div>

                                    <div class="family-tree__member-container">
                                        ${PetDefinition.generateFullCSprite(b.sprite, null, PetDefinition.getSpriteClassName(b))}
                                        <small translate="no">${App.petNameHtml(b)}</small>
                                    </div>

                                    <div class="family-tree__vertical-line"></div>

                                    <div class="family-tree__member-container">
                                        ${PetDefinition.generateFullCSprite(a.sprite, null, PetDefinition.getSpriteClassName(a))}
                                        <small translate="no">${App.petNameHtml(a)}</small>
                                    </div>
                                </div>
                                <div class="family-tree__horizontal-line"></div>
                            `;
                        })
                        .join("")}
                    <div data-fb-focusable style="margin-left: 76px" class="family-tree__member-container">
                        ${petDefinition.getFullCSprite()}
                        <small>${App.formatPetDialog`${petDefinition}`}</small>
                    </div>
                </div>

                <div data-fb-focusable class="b-radius-10 m surface-stylized height-auto inner-padding">
                    ${App.translateText(infoPanelContent)}
                </div>
            `;

        list.scrollArea.appendChild(content);
        App.sendAnalytics("opened_family_tree");
    },
    open_food_list: function (props = {}) {
        const {
            buyMode,
            activeIndex,
            filterType,
            sellMode,
            useMode,
            useModeLabel = "Use",
            useAmount = 1,
            age = App.petDefinition.lifeStage,
            getListOnly,
            allowCookableOnly,
            limitFilter,
            outOfStockPercent = 20,
            priceMult = 1,
        } = props;

        let list = [];
        let sliderInstance;
        const salesDay = App.isSalesDay();
        let index = -1;
        const getIsOutOfStock = App.getOutOfStockCounter(
            App.getDayId(true) + 25,
        );
        for (let food of Object.keys(App.definitions.food)) {
            let isDisabled = false;

            let current = App.definitions.food[food];
            const currentType = current.type || "food";
            const ownedAmount = App.pet.inventory.food[food];
            const isFree = current.price === 0;

            // lifestage check
            if ("age" in current && !current.age.includes(age)) continue;

            // buy mode and should skip
            if (
                buyMode &&
                (isFree ||
                    (!allowCookableOnly && current.cookableOnly) ||
                    current.unbuyable)
            )
                continue;

            // filter type check
            if (filterType && currentType !== filterType) continue;

            if (limitFilter?.({ ...current, ownedAmount })) isDisabled = true;

            // check if current pet has this food on its inventory
            if (current.price && !ownedAmount && !buyMode) {
                continue;
            }

            // auto disable if more less than useAmount
            if (!buyMode && !isFree && ownedAmount < useAmount)
                isDisabled = true;

            // some entries become randomly unavailable to buy for the day
            const isOutOfStock =
                ++index &&
                buyMode &&
                getIsOutOfStock(outOfStockPercent) &&
                currentType !== "med";

            // 50% off on sales day
            const actualPrice = current.price * priceMult;
            let price = actualPrice;
            if (sellMode) {
                if (isFree) continue;
                let sellRate = current.cookableOnly ? 1.5 : 0.75;
                if (App.petDefinition.hasTrait("haggler")) sellRate *= 1.25;
                let sellPrice = Math.floor(actualPrice * sellRate);
                if (!current.cookableOnly && sellPrice > actualPrice) sellPrice = actualPrice - 1;
                price = sellPrice;
            }
            const sellTone = current.cookableOnly ? "positive" : "negative";
            if (salesDay) price = Math.round(price / 2);

            const foodIcon = App.getFoodCSprite(current.sprite);
            const name = food.toUpperCase();
            const count = ownedAmount > 0 ? ownedAmount : !current.price ? "∞" : 0;
            const label = App.translateText(name, { protectExactName: false });
            const stockLabel = App.translateText(`${name} (x${count})`, {
                protectExactName: false,
            });

            const isFavorite = App.petDefinition.isFavorite(
                current.sprite,
                currentType,
            );

            list.push({
                disabled: Boolean(isOutOfStock || isDisabled),
                current,
                foodName: food,
                price,
                icon: foodIcon,
                shortName: `<div class="icon">${foodIcon}</div> <span class="ellipsis">${label}</span>  ${isFavorite ? App.getBadge(App.getIcon("heart", true)) : ""}`,
                name: `
                        ${foodIcon}
                        ${current.cookableOnly ? "★ " : ""}
                        ${isFavorite ? App.getFavoriteItemUI() : ""}
                        ${stockLabel}
                        ${
                            isOutOfStock
                                ? `<b class="red-label">OUT OF STOCK</b>`
                                : `<b>
                                ${
                                    buyMode || sellMode
                                        ? `
                                    ${sellMode ? `<span class="opacity-half">$${current.price} <i class="fa-solid fa-angle-right"></i> </span>` : ""}
                                    <span class="${sellMode ? `seller-analysis ${sellTone}` : ""}">
                                        $${price}
                                    </span>
                                `
                                        : ""
                                }
                            </b>`
                        }
                        ${current.isNew ? App.getBadge("new!") : ""}
                    `,
                onclick: (btn, list) => {
                    // buy mode
                    if (buyMode || sellMode) {
                        if (sellMode) {
                            // sell mode
                            App.pet.stats.gold += price;
                            App.addNumToObject(
                                App.pet.inventory.food,
                                food,
                                -1,
                            );
                        } else {
                            // buying
                            if (!App.pay(price)) return true;
                            App.addNumToObject(App.pet.inventory.food, food, 1);
                            Missions.done(Missions.TYPES.buy_food);
                        }
                        App.handlers.open_food_list({
                            ...props,
                            activeIndex: sliderInstance?.getCurrentIndex(),
                        });
                        return false;
                    }

                    const removeFoodFromInventory = (amount = useAmount) => {
                        const ownedAmount = App.pet.inventory.food[food];

                        if (ownedAmount >= amount) {
                            App.pet.inventory.food[food] -= amount;
                            return true;
                        }

                        return false;
                    };

                    if (useMode) {
                        const useResult = useMode(current);
                        if (useResult) removeFoodFromInventory();
                        return;
                    }

                    // eat mode
                    const reopenFn = (noLongerHungry) => {
                        if (noLongerHungry && currentType == "food") return;
                        App.handlers.open_feeding_menu();
                        App.handlers.open_food_list({
                            ...props,
                            activeIndex: sliderInstance?.getCurrentIndex(),
                        });
                    };

                    App.closeAllDisplays();
                    let ateFood = App.pet.feed(
                        current.sprite,
                        current.hunger_replenish ?? 0,
                        currentType,
                        null,
                        reopenFn,
                    );
                    if (ateFood) {
                        removeFoodFromInventory();

                        let funReplenish = current.fun_replenish ?? 0;
                        if (isFavorite) funReplenish += 10;
                        App.pet.stats.current_fun += funReplenish;

                        App.pet.stats.current_sleep +=
                            current.sleep_replenish ?? 0;

                        App.pet.stats.current_expression +=
                            current.expression_increase ?? 0;
                        App.pet.stats.current_logic +=
                            current.logic_increase ?? 0;
                        App.pet.stats.current_endurance +=
                            current.endurance_increase ?? 0;
                        App.pet.stats.current_discipline +=
                            current.discipline_increase ?? 0;

                        if (
                            App.pet.hasMoodlet("healthy") &&
                            food === "medicine"
                        )
                            App.pet.stats.current_health =
                                App.pet.stats.current_health * 0.6;
                        else
                            App.pet.stats.current_health +=
                                current.health_replenish ?? 0;

                        // custom callback after eating item
                        if (current.payload) {
                            App.queueEvent(current.payload);
                        }
                    }
                },
            });
        }

        if (getListOnly) {
            return list;
        }

        if (!list.length) {
            App.displayPopup(
                `You don't have any consumables, purchase some from the market`,
                2000,
            );
            return;
        }

        if (buyMode) list.push(list.shift());

        let acceptLabel = "Eat";
        if (buyMode) acceptLabel = "Purchase";
        else if (sellMode) acceptLabel = "Sell";
        else if (useMode) acceptLabel = useModeLabel;
        sliderInstance = App.displaySlider(
            list.sort(
                (a, b) => (b?.current?.isNew || 0) - (a?.current?.isNew || 0),
            ),
            activeIndex,
            { accept: acceptLabel },
            buyMode || sellMode
                ? `$${App.pet.stats.gold + (salesDay ? ` <span class="sales-notice">DISCOUNT DAY!</span>` : "")}`
                : null,
        );

        return sliderInstance;
    },
    open_seed_list: function (buyMode, activeIndex, payloadFn) {
        let list = [];
        let sliderInstance;
        const salesDay = App.isSalesDay();
        let index = -1;
        const getIsOutOfStock = App.getOutOfStockCounter(
            App.getDayId(true) + 50,
        );
        for (let plant of Object.keys(App.definitions.plant)) {
            let current = App.definitions.plant[plant];
            const ownedAmount = App.pet.inventory.seeds[plant];

            // buy mode and is free
            if (buyMode && current.price == 0) continue;

            // check if current pet has this seed on its inventory
            if (current.price && !ownedAmount && !buyMode) {
                continue;
            }

            // some entries become randomly unavailable to buy for the day
            const isOutOfStock = ++index && buyMode && getIsOutOfStock(0);

            // 50% off on sales day
            let price = current.price;
            if (salesDay) price = Math.round(price / 2);

            const plantIcon = Plant.getCSprite(
                plant,
                Plant.AGE.grown,
                "seed-pack",
            );
            const name = plant.toUpperCase();
            const count = ownedAmount > 0 ? ownedAmount : current.price ? 0 : "∞";
            const label = App.translateText(name, { protectExactName: false });
            const stockLabel = App.translateText(`${name} seeds (x${count})`, {
                protectExactName: false,
            });

            list.push({
                disabled: isOutOfStock,
                shortName: `<div class="icon">${Plant.getCSprite(plant, Plant.AGE.grown)}</div> <span class="ellipsis">${label}</span>`,
                name: `
                        ${plantIcon}
                        ${stockLabel}
                        ${
                            isOutOfStock
                                ? `<b class="red-label">OUT OF STOCK</b>`
                                : `<b>${buyMode ? `$${price}` : ""}</b>`
                        }
                    `,
                onclick: (btn, list) => {
                    // buy mode
                    if (buyMode) {
                        if (!App.pay(price)) return true;
                        App.addNumToObject(App.pet.inventory.seeds, plant, 1);
                        App.handlers.open_seed_list(
                            true,
                            sliderInstance?.getCurrentIndex(),
                        );
                        return false;
                    }

                    const shouldRemove = payloadFn?.(plant, current); // passing name / object
                    if (shouldRemove) {
                        if (App.pet.inventory.seeds[plant] > 0)
                            App.pet.inventory.seeds[plant] -= 1;
                    }
                },
            });
        }

        if (!list.length) {
            App.displayPopup(
                `You don't have any seeds, purchase some from the market`,
                2000,
            );
            return;
        }

        if (buyMode) list.push(list.shift());

        sliderInstance = App.displaySlider(
            list,
            activeIndex,
            { accept: buyMode ? "Purchase" : "Plant" },
            buyMode
                ? `$${App.pet.stats.gold + (salesDay ? ` <span class="sales-notice">DISCOUNT DAY!</span>` : "")}`
                : null,
        );
        return sliderInstance;
    },
    open_feeding_menu: function () {
        App.displayList(
            [
                {
                    name: "food",
                    onclick: () => {
                        App.handlers.open_food_list({ filterType: "food" });
                        return true;
                    },
                },
                {
                    name: "snacks",
                    onclick: () => {
                        App.handlers.open_food_list({ filterType: "treat" });
                        return true;
                    },
                },
                {
                    name: "meds",
                    onclick: () => {
                        App.handlers.open_food_list({ filterType: "med" });
                        return true;
                    },
                },
                {
                    // _ignore: !App.isTester(),
                    _disable:
                        App.petDefinition.lifeStage <=
                        PetDefinition.LIFE_STAGE.baby,
                    name: `cook`,
                    onclick: () => {
                        return App.displayList([
                            {
                                name: "camera",
                                onclick: () => {
                                    return App.displayConfirm(
                                        `You take 3 pictures to use as ingredients for your soup! after that, tap to stir until it's mixed!`,
                                        [
                                            {
                                                name: "start",
                                                onclick: () =>
                                                    Activities.cookingGame(),
                                            },
                                            {
                                                name: "cancel",
                                                class: "back-btn",
                                                onclick: () => {},
                                            },
                                        ],
                                    );
                                },
                            },
                            {
                                name: `harvests`,
                                onclick: () => {
                                    let allPlants = [];
                                    const getIngredients = (name) => {
                                        pRandom.save();
                                        const seed = hashCode(name);
                                        const results = new Array(3)
                                            .fill(null)
                                            .map((_, i) => {
                                                if (!allPlants.length)
                                                    allPlants = Object.keys(
                                                        App.definitions.plant,
                                                    )
                                                        .map((name) => ({
                                                            ...App.definitions
                                                                .plant[name],
                                                            name,
                                                        }))
                                                        .filter(
                                                            ({ inedible }) =>
                                                                !inedible,
                                                        )
                                                        .map(
                                                            ({ name }) => name,
                                                        );

                                                pRandom.seed =
                                                    seed + (i + 1) * 321 * seed;
                                                const item =
                                                    pRandomFromArray(allPlants);
                                                allPlants.splice(
                                                    allPlants.indexOf(item),
                                                    1,
                                                );
                                                return item;
                                            });
                                        pRandom.load();
                                        return results;
                                    };
                                    const getMinOwnedIngredients = (
                                        ingredients,
                                    ) => {
                                        let minOwnedIngredients = Infinity;
                                        ingredients.forEach(
                                            (ingredientName) => {
                                                const ownedAmount =
                                                    App.pet.inventory.harvests[
                                                        ingredientName
                                                    ];
                                                if (
                                                    minOwnedIngredients >
                                                    ownedAmount
                                                )
                                                    minOwnedIngredients =
                                                        ownedAmount;
                                            },
                                        );
                                        return minOwnedIngredients;
                                    };

                                    return App.displayList([
                                        {
                                            name: `
                                            <div class="flex-between flex-wrap" style="row-gap: 4px">
                                                ${App.getHarvestInventoryUI((item) => !item.def.inedible)}
                                            </div>
                                            `,
                                            type: "text",
                                        },
                                        ...Object.keys(App.definitions.food)
                                            .map((foodName) => ({
                                                ...App.definitions.food[
                                                    foodName
                                                ],
                                                name: foodName,
                                            }))
                                            .filter(
                                                (food) => !food.nonCraftable,
                                            )
                                            .map((food) => {
                                                const ingredients =
                                                    getIngredients(food.name);
                                                const hasAllIngredients =
                                                    ingredients.every(
                                                        (ingredientName) =>
                                                            App.pet.inventory
                                                                .harvests[
                                                                ingredientName
                                                            ],
                                                    );
                                                return {
                                                    ...food,
                                                    ingredients,
                                                    hasAllIngredients,
                                                };
                                            })
                                            .sort(
                                                (a, b) =>
                                                    (b.cookableOnly || false) -
                                                    (a.cookableOnly || false),
                                            )
                                            .sort(
                                                (a, b) =>
                                                    b.hasAllIngredients -
                                                    a.hasAllIngredients,
                                            )
                                            .map((food) => ({
                                                _disable:
                                                    !food.hasAllIngredients,
                                                class: "flex-between",
                                                name: `
                                                    ${App.getFoodCSprite(food.sprite)} = ${App.getHarvestIcons(food.ingredients)}
                                                    ${food.cookableOnly ? App.getBadge("★", "gold") : ""}
                                                `,
                                                onclick: () => {
                                                    const foodLabel =
                                                        App.translateText(food.name, {
                                                            protectExactName: false,
                                                        });
                                                    const maxBatchCookingAmount =
                                                        getMinOwnedIngredients(
                                                            food.ingredients,
                                                        );
                                                    let currentCookAmount = 1;
                                                    const updateCookAmount = (
                                                        amount,
                                                    ) => {
                                                        currentCookAmount =
                                                            Number(amount);
                                                        list.querySelector(
                                                            "#cook-amount",
                                                        ).textContent =
                                                            currentCookAmount;
                                                    };
                                                    const list =
                                                        App.displayList(
                                                            [
                                                                {
                                                                    type: "text",
                                                                    name: `
                                                                <div>How many?</div>
                                                                <div class="mt-4"></div>
                                                                ${
                                                                    App.createRangeSlider(
                                                                        {
                                                                            min: 1,
                                                                            max: maxBatchCookingAmount,
                                                                            _disable:
                                                                                maxBatchCookingAmount ===
                                                                                1,
                                                                            dataList:
                                                                                [
                                                                                    [
                                                                                        1,
                                                                                        1,
                                                                                    ],
                                                                                    [
                                                                                        maxBatchCookingAmount,
                                                                                        maxBatchCookingAmount,
                                                                                    ],
                                                                                ],
                                                                        },
                                                                    ).outerHTML
                                                                }
                                                            `,
                                                                    _mount: (
                                                                        me,
                                                                    ) => {
                                                                        const input =
                                                                            me.querySelector(
                                                                                "input",
                                                                            );
                                                                        input.value =
                                                                            currentCookAmount;
                                                                        input.addEventListener(
                                                                            "input",
                                                                            () =>
                                                                                updateCookAmount(
                                                                                    input.value,
                                                                                ),
                                                                        );
                                                                    },
                                                                },
                                                                {
                                                                    name: `<span class="icon">${App.getFoodCSprite(food.sprite)}</span> <span class="mr-auto">Cook</span> x<span id="cook-amount">${currentCookAmount}</span>`,
                                                                    onclick:
                                                                        () => {
                                                                            const label = `${food.cookableOnly ? "★ " : ""}${foodLabel}`;
                                                                            const question = App.translateText(
                                                                                `Cook <div>${App.getFoodCSprite(food.sprite)}</div> <b>${label}</b> <span>x${currentCookAmount}</span>?`,
                                                                            );
                                                                            const confirm =
                                                                                App.displayConfirm(
                                                                                    `
                                                                    ${question}
                                                                    <button id="effects" style="display: none; position: absolute; bottom: 0; right: 0" class="generic-btn stylized"><b>effects</b></button>
                                                                `,
                                                                                    [
                                                                                        {
                                                                                            name: "yes",
                                                                                            onclick:
                                                                                                () => {
                                                                                                    food.ingredients.forEach(
                                                                                                        (
                                                                                                            ingredient,
                                                                                                        ) => {
                                                                                                            if (
                                                                                                                App
                                                                                                                    .pet
                                                                                                                    .inventory
                                                                                                                    .harvests[
                                                                                                                    ingredient
                                                                                                                ] >=
                                                                                                                currentCookAmount
                                                                                                            )
                                                                                                                App.pet.inventory.harvests[
                                                                                                                    ingredient
                                                                                                                ] -=
                                                                                                                    currentCookAmount;
                                                                                                        },
                                                                                                    );
                                                                                                    Activities.cookingGame(
                                                                                                        {
                                                                                                            skipCamera: true,
                                                                                                            resultFoodName:
                                                                                                                food.name,
                                                                                                            resultFoodAmount:
                                                                                                                currentCookAmount,
                                                                                                            stirringSpeed: 0.0095,
                                                                                                            ingredientObjects:
                                                                                                                food.ingredients.map(
                                                                                                                    (
                                                                                                                        name,
                                                                                                                    ) =>
                                                                                                                        new Object2d(
                                                                                                                            {
                                                                                                                                img: App
                                                                                                                                    .constants
                                                                                                                                    .PLANT_SPRITESHEET,
                                                                                                                                spritesheet:
                                                                                                                                    {
                                                                                                                                        ...App
                                                                                                                                            .constants
                                                                                                                                            .PLANT_SPRITESHEET_DIMENSIONS,
                                                                                                                                        cellNumber:
                                                                                                                                            App
                                                                                                                                                .definitions
                                                                                                                                                .plant[
                                                                                                                                                name
                                                                                                                                            ]
                                                                                                                                                .sprite +
                                                                                                                                            2,
                                                                                                                                    },
                                                                                                                            },
                                                                                                                        ),
                                                                                                                ),
                                                                                                        },
                                                                                                    );
                                                                                                },
                                                                                        },
                                                                                        {
                                                                                            name: "no",
                                                                                            class: "back-btn",
                                                                                            onclick:
                                                                                                () => {},
                                                                                        },
                                                                                    ],
                                                                                );

                                                                            const effectsBtn =
                                                                                confirm.querySelector(
                                                                                    "#effects",
                                                                                );
                                                                            if (
                                                                                effectsBtn
                                                                            ) {
                                                                                effectsBtn.onclick =
                                                                                    () =>
                                                                                        App.handlers.open_food_stats(
                                                                                            food.name,
                                                                                        );
                                                                            }

                                                                            return true;
                                                                        },
                                                                },
                                                            ],
                                                            null,
                                                            foodLabel,
                                                        );
                                                    return true;
                                                },
                                            })),
                                        {
                                            name: `★ Symbol indicates the item is only obtainable from cooking and has special effect(s)`,
                                            type: "info",
                                        },
                                    ]);
                                },
                            },
                        ]);
                    },
                },
            ],
            null,
            "Feeding",
        );
    },
    open_stats_menu: function () {
        const hasNewlyUnlockedAchievements =
            App.handlers.open_achievements_list(true);
        App.displayList(
            [
                {
                    name: "stats",
                    onclick: () => {
                        App.handlers.open_stats();
                        return true;
                    },
                },
                {
                    name: "profile",
                    onclick: () => {
                        App.handlers.open_profile();
                        return true;
                    },
                },
                {
                    name: `family tree`,
                    onclick: () => {
                        App.handlers.open_family_tree();
                        return true;
                    },
                },
                {
                    name: App.translateText("collection", { protectExactName: false }),
                    onclick: () => {
                        App.handlers.open_character_collection();
                        return true;
                    },
                },
                {
                    name: `achievements ${hasNewlyUnlockedAchievements ? App.getBadge("Rewards!") : ""}`,
                    onclick: () => {
                        App.handlers.open_achievements_list();
                        return true;
                    },
                },
                {
                    name: "set nickname",
                    onclick: () => {
                        App.handlers.show_set_pet_name_dialog("Enter a new name for your pet:");
                        return true;
                    },
                },
                {
                    _disable: !App.petDefinition?.deceasedPredecessors?.length,
                    name: `past generations`,
                    onclick: () => {
                        const generations =
                            App.petDefinition?.deceasedPredecessors?.map(
                                (def) => {
                                    const petDefinition = new PetDefinition(
                                        def,
                                    );
                                    return {
                                        name: `${petDefinition.getCSprite()} ${App.formatPetDialog`${petDefinition}`}`,
                                        onclick: () => {
                                            App.handlers.open_family_tree(
                                                petDefinition,
                                                true,
                                            );
                                            return true;
                                        },
                                    };
                                },
                            );
                        App.displayList([
                            {
                                name: "Select the generation",
                                type: "text",
                            },
                            ...generations,
                        ]);
                        return true;
                    },
                },
            ],
            null,
            "Information",
        );
    },
    open_active_buffs: (type) => {
        if (typeof type !== "string") type = null;

        const activeBuffs = Object.values(App.definitions.gameplay_buffs)
            .filter((buff) => (type ? buff.type === type : true))
            .filter((buff) => App.isGameplayBuffActive(buff.key));
        const buffsUI = activeBuffs
            .map((buff) => App.getGameplayBuffUI(buff))
            .join("<hr>");
        return App.displayList([
            {
                name: activeBuffs.length
                    ? buffsUI
                    : App.getEmptyStateUI(`No ${type ?? "active"} buffs`),
                type: "text",
            },
            {
                name: "You can get buffs by adopting animals in the backyard!",
                type: "info",
            },
        ]);
    },
    open_traits: () => {
        const traitKeys = Object.keys(App.definitions.traits);

        return App.displayList(
            traitKeys.map((key) => ({
                name: `${App.getTraitCSprite(key)} ${App.definitions.traits[key].name}`,
                onclick: () => {},
            })),
        );
    },
    open_profile: function () {
        const petExpTraitIcons = [
            {
                title: "Potty-trained",
                img: "resources/img/misc/poop.png",
                condition: App.pet.stats.is_potty_trained,
            },
            {
                title: "Revived",
                img: "resources/img/misc/ghost_02.png",
                condition: App.pet.stats.is_revived_once,
            },
            {
                title: "Immortal",
                img: "resources/img/misc/infinity_01.png",
                condition: App.pet.stats.is_ghost,
            },
        ];
        const unknownTraitIcon = `<span class="opacity-half">?</span>`;
        const wrapAsIcon = ({ content, onClickPopupContent }) => `<div
                ${onClickPopupContent ? `data-popup="${onClickPopupContent}"` : ""}
                class="pet-trait-icon click-sound">
                    ${content}
                </div>`;
        const getFavoriteIcon = (type) => {
            const value = App.petDefinition.stats.favorites[type];

            const getDescription = (name) =>
                `<small>Favorite ${type}:</small> <div> <b>${name ?? "Invalid"}</b> </div>`;

            if (!value) return "";

            if (["treat", "food"].includes(type)) {
                const def =
                    Object.entries(App.definitions.food).find(
                        ([_, item]) => item.sprite === value,
                    ) || [];
                return wrapAsIcon({
                    content: `${App.getFoodCSprite(value)}`,
                    onClickPopupContent: getDescription(def[0]),
                });
            }
        };

        const playTimeDuration = moment.duration(App.playTime);

        const list = UI.genericListContainer();
        const content = UI.empty("flex flex-dir-col flex-1");
        content.innerHTML = `
                <div data-fb-focusable class="flex-center flex-1 flex flex-gap-05 inner-padding surface-stylized height-auto relative">
                    ${App.petDefinition.getCSprite(true)}
                    <b>
                        <span>${App.getPetGenderIcon(App.petDefinition)} <span data-pet-profile-name translate="no" class="text-transform-none"></span></span>
                        <br>
                        <small>${App.translateText(`${App.petDefinition.getLifeStageLabel()} - gen ${App.petDefinition.family.length + 1}`, { protectExactName: false })}</small>
                    </b>
                    ${
                        App.pet.stats.is_ghost
                            ? `
                        <b>
                            ${App.pet.stats.is_ghost === PetDefinition.GHOST_TYPE.angel ? App.constants.SPANS.angel : ""}
                            ${App.pet.stats.is_ghost === PetDefinition.GHOST_TYPE.devil ? App.constants.SPANS.monster : ""}
                        </b>
                        `
                            : ""
                    }
                    <span>
                        Born ${moment(App.petDefinition.birthday).fromNow()}
                    </span>
                </div>
                ${PocketPetOffline.restrictsPairing(App.petDefinition, App.settings) &&
                    !PocketPetOffline.oppositeGender(App.pet.stats.gender)
                    ? `<small class="inner-padding surface-stylized">${App.translateText(
                        "This pet cannot propose while gender rules are enabled.",
                        { protectExactName: false },
                    )}</small>`
                    : ""}
                <div class="surface-stylized inner-padding flex flex-gap-05 flex-dir-col">
                    <small>Traits:</small>
                    <div data-fb-focusable class="relative mt-6 width-full">
                        <div class="stats-label left-0">Experience</div>
                        <div class="pet-trait-icons-container">
                            ${petExpTraitIcons
                                .map((icon) => {
                                    return `<div data-popup="<small>exp trait:</small> <br> <b>${icon.title}</b> <small>(${icon.condition ? "active" : "inactive"})</small>" title="${icon.title}" class="pet-trait-icon click-sound ${!icon.condition ? "disabled" : ""}">
                                    <img src="${icon.img}"></img>
                                </div>`;
                                })
                                .join("")}
                        </div>
                    </div>
                    <div data-fb-focusable class="relative mt-6 width-full">
                        <div class="stats-label left-0">Personality</div>
                        <div class="pet-trait-icons-container">
                            ${!App.petDefinition.traits.length ? unknownTraitIcon : ""}
                            ${App.petDefinition.traits
                                .map((key) => {
                                    const definition =
                                        App.definitions.traits[key];
                                    if (!definition) return unknownTraitIcon;
                                    return `<div data-popup="<small>trait:</small> <br> <b>${definition.name}</b><br><small>${definition.description}</small>" title="${definition.name}" class="pet-trait-icon click-sound">
                                    ${App.getTraitCSprite(key)}
                                </div>`;
                                })
                                .join("")}
                        </div>
                    </div>
                    <div data-fb-focusable class="relative mt-6 width-full">
                        <div class="stats-label left-0">Zodiac sign</div>
                        <div class="pet-trait-icons-container">
                            ${App.getZodiacSign(App.petDefinition.birthday)}
                        </div>
                    </div>
                    <div data-fb-focusable class="relative mt-6 width-full">
                        <div class="stats-label left-0">Favorites</div>
                        <div class="pet-trait-icons-container">
                            ${!Object.keys(App.pet.stats.favorites).length ? unknownTraitIcon : ""}
                            ${getFavoriteIcon("food")}
                            ${getFavoriteIcon("treat")}
                        </div>
                    </div>
                </div>
                <div data-fb-focusable class="user-id surface-stylized inner-padding text-transform-none">
                    <div class="flex flex-dir-col">
                        <small>play time:</small>
                        <span>${Math.floor(playTimeDuration.asHours())} hours and ${playTimeDuration.minutes()} minutes</span>
                    </div>
                </div>
            `;

        content.querySelector("[data-pet-profile-name]").textContent = App.getPetDisplayName(App.petDefinition);
        list.scrollArea.appendChild(content);
    },
    copyToClipboard: (content) => {
        navigator.clipboard.writeText(content);
        App.displayPopup("Copied!");
    },
    open_plant_stats: function (plant) {
        const list = UI.genericListContainer();
        const content = UI.empty();

        const { wateredDuration, deathDuration, growthDelay } =
            plant.getStatDurations();

        const getTimeDisplay = (time, pastMessage) => {
            const timeAsMoment = moment(time);
            // const text = timeAsMoment.fromNow(true);
            const text = App.getPreciseTimeFromNow(time);
            const isPast = timeAsMoment.isBefore(moment());

            if (isPast)
                return `<span class="overflow-hidden ellipsis" style="opacity: 0.7;text-decoration: line-through;display: block;">${pastMessage}</span>`;

            return `<span">${text}</span>`;
        };

        const nextGrowthTime = !plant.isDead
            ? plant.lastGrowthTime + growthDelay
            : -1;
        const deathTime = plant.lastWatered + deathDuration;
        const hydratedTime = plant.lastWatered + wateredDuration;

        let innerContent = `
                <div>
                    <b>GROWS IN:</b>
                    <div class="surface-stylized inner-padding">${getTimeDisplay(nextGrowthTime, "GROWN")}</div>
                </div>
                <div>
                    <b>Dehydrates in:</b>
                    <div class="surface-stylized inner-padding">${getTimeDisplay(hydratedTime, "DEHYDRATED")}</div>
                </div>
                <div>
                    <b>DIES IN:</b>
                    <div><small>(after dehydration)</small></div>
                    <div class="surface-stylized inner-padding">${getTimeDisplay(deathTime, "WILTED")}</div>
                </div>
            `;

        content.innerHTML = `
                <div class="inner-padding b-radius-10 m surface-stylized">
                    ${innerContent}
                </div>
            `;

        list.scrollArea.appendChild(content);
    },
    open_achievements_list: function (checkIfHasNewUnlocks) {
        const configureAchievement = (
            id,
            name,
            description,
            condition,
            rewardFn,
        ) => {
            const unlockEventName = `unlocked_${id}_achievement`;
            const unlockEventState = App.getEvent(unlockEventName);
            const title = App.translateText(name, { protectExactName: false });

            let badge = App.getBadge("★", "gray");
            if (!unlockEventState) {
                badge = App.getBadge("★");
            }

            const btn = {
                name: condition
                    ? `<small>${title}</small>${badge}`
                    : `<small><i class="fa-solid fa-lock"></i> ${title}</small>`,
                _disable: !condition,
                isNewlyUnlocked: condition && !unlockEventState,
                onclick: () => {
                    if (!condition) return true;
                    const details = App.translateText(description, {
                        protectExactName: false,
                    });
                    App.displayConfirm(
                        `<b>${title}</b> <br><br> ${details}`,
                        [
                            {
                                name: unlockEventState
                                    ? "reward collected"
                                    : "collect reward",
                                class: unlockEventState && "disabled",
                                onclick: () => {
                                    App.sendAnalytics(
                                        "achievement_reward_collect",
                                        name,
                                    );
                                    App.addEvent(unlockEventName);
                                    // do this to remove the badge from achievements
                                    // button in stats menu
                                    App.closeAllDisplays();
                                    UI.lastClickedButton = null;
                                    App.handlers.open_stats_menu();
                                    App.handlers.open_achievements_list();

                                    if (rewardFn) rewardFn();
                                },
                            },
                            {
                                name: "close",
                                class: "back-btn",
                                onclick: () => {
                                    App.handlers.open_achievements_list();
                                },
                            },
                        ],
                    );
                    return false;
                },
            };

            return btn;
        };

        const list = Object.keys(App.definitions.achievements)
            .map((id) => {
                const { name, description, checkProgress, getReward } =
                    App.definitions.achievements[id];
                return configureAchievement(
                    id,
                    name,
                    description,
                    checkProgress(),
                    getReward,
                );
            })
            .sort((a, b) =>
                a._disable == b._disable ? 0 : a._disable ? 1 : -1,
            )
            .sort((a, b) =>
                a.isNewlyUnlocked == b.isNewlyUnlocked
                    ? 0
                    : a.isNewlyUnlocked
                      ? -1
                      : 1,
            );

        if (checkIfHasNewUnlocks) {
            return list.some((a) => a.isNewlyUnlocked);
        }

        return App.displayList(list, null, "Achievements");
    },
    open_item_list: function (buyMode, activeIndex, customPayload, useModeLabel = "Use") {
        let list = [];
        let sliderInstance;
        let salesDay = App.isSalesDay();
        for (let item of Object.keys(App.definitions.item)) {
            // check if current pet has this item on its inventory
            if (!App.pet.inventory.item[item] && !buyMode) {
                continue;
            }
            let current = App.definitions.item[item];

            // 50% off on sales day
            let price = current.price;
            if (salesDay) price = Math.round(price / 2);

            const iconElement = App.getItemCSprite(current.sprite);
            const name = item.toUpperCase();
            const label = App.translateText(name, { protectExactName: false });
            const stockLabel = App.translateText(
                `${name} (x${App.pet.inventory.item[item] || 0})`,
                { protectExactName: false },
            );

            list.push({
                isNew: !!current.isNew,
                shortName: `<div class="icon">${iconElement}</div> <span class="ellipsis">${label}</span>`,
                name: `
                        ${iconElement}
                        ${stockLabel}
                        <b>${buyMode ? `$${price}` : ""}</b>
                        ${current.isNew ? App.getBadge("new!") : ""}
                    `,
                onclick: (btn, list) => {
                    if (buyMode) {
                        if (!App.pay(price)) return true;
                        App.temp.purchasedMallItem = true;
                        App.addNumToObject(App.pet.inventory.item, item, 1);
                        App.handlers.open_item_list(
                            true,
                            sliderInstance?.getCurrentIndex(),
                        );
                        return false;
                    }

                    if (customPayload) {
                        return customPayload({ ...current, name: item });
                    }

                    if (
                        "age" in current &&
                        !current.age?.includes(App.petDefinition.lifeStage)
                    ) {
                        return App.displayPopup(
                            `This item is not appropriate for ${App.petNameHtml(App.petDefinition)}'s age!`,
                        );
                    }
                    Activities.useItem({ ...current, name: item });
                },
            });
        }

        if (!list.length) {
            App.displayPopup(
                `You don't have any items, purchase some from the mall`,
                2000,
            );
            return;
        }

        list = list.sort((a, b) => b.isNew - a.isNew);
        sliderInstance = App.displaySlider(
            list,
            activeIndex,
            { accept: buyMode ? "Purchase" : useModeLabel },
            buyMode
                ? `$${App.pet.stats.gold + (salesDay ? ` <span class="sales-notice">DISCOUNT DAY!</span>` : "")}`
                : null,
        );
        return sliderInstance;
        return App.displayList(list);
    },
    open_craftables_list: function () {
        let sliderInstance;
        const {
            room_background: roomBackgroundDefs,
            accessories: accessoryDefs,
        } = App.definitions;

        const removeOneHarvestFromInventory = (name) => {
            if (App.pet.inventory.harvests[name] > 0)
                App.pet.inventory.harvests[name] -= 1;
        };
        const craftableLabel = (name, type) =>
            App.translateText(name, {
                context: type === "room" ? "room" : undefined,
                protectExactName: false,
            });

        const getCraftableUIDef = (current, type, owned) => ({
            current,
            isNew: !!current.isNew,
            shortName: `<span class="ellipsis">${craftableLabel(current.name.toUpperCase(), type)}</span>`,
            name: `
                    ${
                        current.icon ??
                        `<img style="
                            width: min-content;
                            align-self: center;
                        " src="${App.checkResourceOverride(current.image)}"></img>`
                    }
                    ${craftableLabel(current.name.toUpperCase(), type)}
                    <small>${App.translateText(type, { protectExactName: false })}</small>
                    <b class="flex-center flex-dir-row">
                    ${
                        owned
                            ? App.translateText("OWNED", {
                                  protectExactName: false,
                              })
                            : App.getHarvestIcons(
                                  current.craftingRecipe,
                                  undefined,
                                  "opacity-half",
                              )
                    }
                    </b>
                    ${current.isNew ? App.getBadge("new!") : ""}
                `,
            onclick: () => {
                if (owned)
                    return App.displayPopup(
                        `You already own the this ${type}!`,
                    );

                const hasAllIngredients = current.craftingRecipe.every(
                    (ingredientName) =>
                        App.pet.inventory.harvests[ingredientName],
                );
                if (!hasAllIngredients)
                    return App.displayPopup(
                        `You cannot craft this ${type} due to missing ingredients`,
                    );

                current.craftingRecipe.forEach((ingredient) =>
                    removeOneHarvestFromInventory(ingredient),
                );

                App.displayPopup(`Crafted x1 <b>${craftableLabel(current.name, type)}</b>!`);

                switch (type) {
                    case "room":
                        App.closeAllDisplays();
                        Activities.redecorRoom();
                        App.scene.home.image = App.checkResourceOverride(
                            current.image,
                        );
                        break;
                    case "furniture":
                        App.ownedFurniture.push({
                            id: current.id,
                            x: "50%",
                            y: "50%",
                            isActive: false,
                        });
                        break;
                    case "accessory":
                        App.pet.inventory.accessory[current.name] = true;
                        break;
                }

                App.sendAnalytics("craft", current.name);
                App.pet.stats.current_expression += 2;
                App.pet.stats.current_logic += 3;
            },
        });

        // room backgrounds
        const rooms = Object.keys(roomBackgroundDefs)
            .map((roomName) => ({
                ...roomBackgroundDefs[roomName],
                image: App.getFurnishableBackground(
                    roomBackgroundDefs[roomName].image,
                ),
                name: roomName,
            }))
            .filter((room) => room.isCraftable)
            .map((current) =>
                getCraftableUIDef(
                    current,
                    "room",
                    current.image === App.scene.home.image,
                ),
            );

        // furniture
        const furniture = App.definitions.furniture
            .filter((item) => item.isCraftable)
            .map((current) =>
                getCraftableUIDef(
                    current,
                    "furniture",
                    !!App.ownedFurniture.find((f) => f.id === current.id),
                ),
            );

        // accessories
        const accessories = Object.keys(accessoryDefs)
            .map((name) => ({ ...accessoryDefs[name], name }))
            .filter((current) => current.isCraftable)
            .map((current) =>
                getCraftableUIDef(
                    { ...current, icon: App.getAccessoryCSprite(current.name) },
                    "accessory",
                ),
            );

        const list = [...rooms, ...furniture, ...accessories].sort(
            (a, b) => b.isNew - a.isNew,
        );

        if (App.isTester()) {
            const ingredientUsageMap = {};
            Object.keys(App.definitions.plant).forEach((ing) => {
                if (App.definitions.plant[ing].inedible)
                    App.addNumToObject(ingredientUsageMap, ing, 0);
            });
            list.forEach((item) => {
                item.current.craftingRecipe.forEach((ing) =>
                    App.addNumToObject(ingredientUsageMap, ing, 1),
                );
            });
            console.log({ ingredientUsageMap });
        }

        sliderInstance = App.displaySlider(list, null, { accept: "Craft" });
        return sliderInstance;
    },
    open_room_background_list: function (onlyFurnishables, filterFn) {
        let list = [];
        let sliderInstance;
        let salesDay = App.isSalesDay();
        for (let room of Object.keys(App.definitions.room_background)) {
            const absCurrent = App.definitions.room_background[room];

            if (filterFn && !filterFn(absCurrent)) continue;
            else if (!filterFn && absCurrent.isCraftable) continue;

            let current = onlyFurnishables
                ? {
                      ...absCurrent,
                      image: App.getFurnishableBackground(absCurrent.image),
                  }
                : absCurrent;

            // check for unlockables
            if (current.unlockKey && !App.getRecord(current.unlockKey)) {
                continue;
            }

            // check for condition
            if (current.condition && !current.condition()) {
                continue;
            }

            // 50% off on sales day
            let price = current.price;
            if (onlyFurnishables) price /= 1.5;
            if (salesDay) price = price / 2;
            price = Math.round(price);

            // room type
            const roomType = current.type ?? "home";
            const scene = App.scene[roomType];
            if (!scene)
                return console.error("Invalid scene:", { roomType, scene });

            const defaultTypeImage = scene.image || App.scene.home.image;

            const icon = current.icon || current.image;
            const name = room.toUpperCase();
            const label =
                App.translateText?.(name, {
                    context: "room",
                    protectExactName: false,
                }) ?? name;

            list.push({
                isNew: !!current.isNew,
                shortName: `<span class="ellipsis">${label}</span>`,
                name: `<img style="min-height: 64px" src="${App.checkResourceOverride(icon)}"></img> ${label} <b>$${price}</b> ${current.isNew ? App.getBadge("new!") : ""}`,
                onclick: (btn, list) => {
                    if (current.image === defaultTypeImage) {
                        App.displayPopup("You already own this room");
                        return true;
                    }

                    if (!App.pay(price)) return true;

                    App.closeAllDisplays();
                    Activities.redecorRoom();
                    App.setScene(scene, true);
                    scene.image = current.image;

                    App.sendAnalytics("home_background_change", scene.image);

                    return false;
                },
            });
        }

        list = list.sort((a, b) => b.isNew - a.isNew);
        sliderInstance = App.displaySlider(
            list,
            null,
            { accept: "Purchase" },
            `$${App.pet.stats.gold + (salesDay ? ` <span class="sales-notice">DISCOUNT DAY!</span>` : "")}`,
        );
        return sliderInstance;
    },
    open_shell_background_list: function () {
        let sliderInstance;
        const list = App.definitions.shell_background
            .filter(
                (current) =>
                    !(current.unlockKey && !App.getRecord(current.unlockKey)),
            )
            .sort((a, b) => b.isNew - a.isNew)
            .map((current) => {
                return {
                    name: `<img src="${current.image}"></img>${current.isNew ? App.getBadge("new!") : ""}`,
                    onclick: (btn, list) => {
                        App.setShellBackground(current.image);
                        return true;
                    },
                };
            });

        sliderInstance = App.displaySlider(list, null, { accept: "Set" });
        return sliderInstance;
    },
    open_background_pattern_list: function () {
        let sliderInstance;
        const list = App.definitions.background_pattern
            .filter(
                (current) =>
                    !(current.unlockKey && !App.getRecord(current.unlockKey)),
            )
            .sort((a, b) => b.isNew - a.isNew)
            .map((current) => {
                const label = App.translateText(current.name, { protectExactName: false });
                return {
                    name: `
                        <img style="box-shadow: inset 0 0 0 100vw #0000009e;" src="${App.checkResourceOverride(current.image)}"></img>
                        ${current.isNew ? App.getBadge("new!") : ""}
                        <div>
                            ${label}
                        </div>
                    `,
                    onclick: () => {
                        if (App.settings.backgroundPattern === current.image)
                            App.settings.backgroundPattern = false;
                        else App.settings.backgroundPattern = current.image;
                        App.applySettings();
                        App.save();
                        return true;
                    },
                };
            });

        sliderInstance = App.displaySlider(list, null, { accept: "Toggle" });
        return sliderInstance;
    },
    open_decoration_overlay_list: function () {
        let sliderInstance;
        const list = Object.keys(App.definitions.decoration_overlay)
            .map((key) => ({ ...App.definitions.decoration_overlay[key], key }))
            .sort((a, b) => b.isNew - a.isNew)
            .map((current) => {
                const label = App.translateText(current.name, { protectExactName: false });
                return {
                    name: `
                        <img style="box-shadow: inset 0 0 0 100vw #0000009e;" src="${App.checkResourceOverride(current.assets[0])}"></img>
                        ${current.isNew ? App.getBadge("new!") : ""}
                        <div>
                            ${label}
                        </div>
                    `,
                    onclick: () => {
                        if (App.settings.decorationOverlay === current.key)
                            App.settings.decorationOverlay = false;
                        else App.settings.decorationOverlay = current.key;
                        App.initDecorationOverlay();
                        App.save();
                        return true;
                    },
                };
            });

        sliderInstance = App.displaySlider(list, null, { accept: "Toggle" });
        return sliderInstance;
    },
    open_accessory_list: function (props = {}) {
        const {
            buyMode,
            activeIndex,
            accessShop,
            onClose,
            useMode,
            useModeLabel = "Use",
        } = props;

        let list = [];
        let sliderInstance;
        let salesDay = App.isSalesDay();
        for (let accessoryName of Object.keys(App.definitions.accessories)) {
            // check if current pet has this item in its inventory
            if (!App.pet.inventory.accessory[accessoryName] && !buyMode) {
                continue;
            }
            let current = App.definitions.accessories[accessoryName];

            if (buyMode && (current.isCraftable || current.price === -1))
                continue;
            if (buyMode && accessShop !== current.accessShop) continue;

            // check for unlockables
            if (current.unlockKey && !App.getRecord(current.unlockKey)) {
                continue;
            }

            // 50% off on sales day
            let price = current.price;
            if (salesDay) price = Math.round(price / 2);

            const equipped =
                App.petDefinition.accessories.includes(accessoryName);
            const owned = App.pet.inventory.accessory[accessoryName];

            const reopen = (buyMode) => {
                if (!buyMode) App.handlers.open_stuff_menu();
                App.handlers.open_accessory_list({
                    ...props,
                    activeIndex: sliderInstance?.getCurrentIndex(),
                });
                return false;
            };

            const accessoryIcon = App.getAccessoryCSprite(accessoryName);
            const label = App.translateText(accessoryName.toUpperCase(), {
                protectExactName: false,
            });
            const status = buyMode
                ? (owned ? "OWNED" : `$${price}`)
                : (equipped ? "EQUIPPED" : "NOT EQUIPPED");
            const statusLabel = App.translateText(status, {
                protectExactName: false,
            });

            list.push({
                isNew: !!current.isNew,
                shortName: `<span class="ellipsis">${label}</span>`,
                name: `
                        ${accessoryIcon}
                        ${label}
                        <b>${statusLabel}</b>
                        ${current.isNew ? App.getBadge("new!") : ""}
                    `,
                onclick: (btn, list) => {
                    if (buyMode) {
                        if (App.pet.inventory.accessory[accessoryName]) {
                            App.displayPopup("You already own this accessory");
                            return true;
                        }
                        if (!App.pay(price)) return true;
                        App.temp.purchasedMallItem = true;
                        App.pet.inventory.accessory[accessoryName] = true;
                        return reopen(buyMode);
                    }

                    if (useMode) {
                        const useResult = useMode({
                            ...current,
                            name: accessoryName,
                            equipped,
                        });
                        if (useResult) {
                            App.pet.inventory.accessory[accessoryName] = false;
                        }
                        return;
                    }

                    // toggle equip mode
                    if (equipped)
                        App.petDefinition.accessories.splice(
                            App.petDefinition.accessories.indexOf(
                                accessoryName,
                            ),
                            1,
                        );
                    else App.petDefinition.accessories.push(accessoryName);
                    Activities.getDressed(
                        () => App.pet.equipAccessories(),
                        reopen,
                        !equipped,
                    );
                    App.sendAnalytics(
                        "accessory",
                        `${accessoryName} (${!equipped})`,
                    );
                },
            });
        }

        if (!list.length) {
            App.displayPopup(
                `You don't have any accessories, purchase some from the mall`,
                2000,
            );
            return;
        }

        const getButtonLabel = () => {
            if (useMode) return useModeLabel;
            if (buyMode) return "Purchase";
            return "Toggle";
        };

        list = list.sort((a, b) => b.isNew - a.isNew);
        sliderInstance = App.displaySlider(
            list,
            activeIndex,
            {
                accept: getButtonLabel(),
            },
            buyMode
                ? `$${App.pet.stats.gold + (salesDay ? ` <span class="sales-notice">DISCOUNT DAY!</span>` : "")}`
                : null,
        );
        return sliderInstance;
    },
    open_furniture_list: function (activeIndex) {
        let list = [];
        let sliderInstance;
        let salesDay = App.isSalesDay();

        App.definitions.furniture.forEach((current) => {
            // // check for unlockables
            // if(current.unlockKey && !App.getRecord(current.unlockKey)){
            //     continue;
            // }

            if (current.isCraftable || current.bundleOnly) return;

            // 50% off on sales day
            let price = current.price ?? 1;
            if (salesDay) price = Math.round(price / 2);
            const itemIds = current.bundleItems ?? [current.id];
            const missingItems = () =>
                itemIds.filter((id) => !App.ownedFurniture.some((item) => item.id === id));
            const owned = missingItems().length === 0;

            const reopen = () => {
                App.handlers.open_furniture_list(
                    sliderInstance?.getCurrentIndex(),
                );
                return false;
            };

            const image = App.checkResourceOverride(current.image);
            const label = App.translateText(current.name.toUpperCase(), {
                protectExactName: false,
            });
            const name = `
                <img style="min-height: 64px; object-fit: contain;" src="${image}"></img>
                ${label}
                <b>
                ${owned ? "OWNED" : `$${price}`}
                </b>
                ${current.isNew ? App.getBadge("new!") : ""}
                `;

            list.push({
                isNew: !!current.isNew,
                shortName: `<span class="ellipsis">${label}</span>`,
                name,
                onclick: () => {
                    const purchase = () => {
                        const ids = missingItems();
                        if (!ids.length)
                            return App.displayPopup(
                                `You already own the this furniture!`,
                            );

                        if (!App.pay(price)) return true;
                        App.temp.purchasedMallItem = true;
                        App.ownedFurniture.push(
                            ...ids.map((id) => ({
                                id,
                                x: "50%",
                                y: "50%",
                                isActive: false,
                            })),
                        );
                        App.save();
                        return reopen();
                    };

                    if (!current.bundleItems || !missingItems().length) return purchase();
                    return App.displayConfirm(
                        ...GenericUIDef.binaryConfirm({
                            text: `${label} <b>$${price}</b>`,
                            acceptLabel: "Purchase",
                            declineLabel: "Cancel",
                            onAccept: purchase,
                        }),
                    );
                },
            });
        });

        list = list.sort((a, b) => b.isNew - a.isNew);
        sliderInstance = App.displaySlider(
            list,
            activeIndex,
            { accept: "Purchase" },
            `$${App.pet.stats.gold + (salesDay ? ` <span class="sales-notice">DISCOUNT DAY!</span>` : "")}`,
        );
        return sliderInstance;
    },
    open_active_furniture_list: function () {
        const furniturePersona = (definition) =>
            App.getPersona(
                App.translateText(definition?.name ?? "", {
                    protectExactName: false,
                }),
                definition?.image,
            );
        const list = [
            ...App.activeFurnitureObjects.map((savedFurniture) => {
                const furnitureDef = App.getFurnitureDefFromId(
                    savedFurniture.def.id,
                );
                const persona = furniturePersona(furnitureDef);
                return {
                    name: persona,
                    onclick: () => {
                        return App.displayList([
                            {
                                name: `<div class="flex flex-center height-auto">${persona}</div>`,
                                type: "text",
                            },
                            {
                                name: "edit position",
                                onclick: () => {
                                    App.closeAllDisplays();
                                    App.editFurniture(savedFurniture, () => {
                                        App.handlers.open_active_furniture_list();
                                    });
                                },
                            },
                            {
                                name: "remove",
                                class: "back-btn",
                                onclick: () => {
                                    return App.displayConfirm(
                                        `Are you sure you want to remove this furniture from the room?`,
                                        [
                                            {
                                                name: "yes",
                                                onclick: () => {
                                                    savedFurniture.def.isActive = false;
                                                    App.handleFurnitureSpawn();
                                                    App.closeAllDisplays();
                                                    App.handlers.open_active_furniture_list();
                                                },
                                            },
                                            {
                                                name: "no",
                                                class: "back-btn",
                                                onclick: () => {},
                                            },
                                        ],
                                    );
                                },
                            },
                        ]);
                    },
                };
            }),
        ];

        const occupiedLength = list.length;
        for (
            let i = 0;
            i < App.constants.MAX_PLACED_FURNITURE - occupiedLength;
            i++
        ) {
            list.push({
                name: '<div class="width-full flex-center"> + </div>',
                onclick: () => {
                    // add furniture
                    const list = App.ownedFurniture
                        ?.filter((f) => !f.isActive)
                        .slice()
                        .reverse()
                        .map((furniture) => {
                            const def = App.getFurnitureDefFromId(furniture.id);
                            return {
                                _ignore: !def,
                                name: furniturePersona(def),
                                onclick: () => {
                                    furniture.isActive = true;
                                    App.closeAllDisplays();
                                    const furnitureObjects =
                                        App.handleFurnitureSpawn();
                                    const currentObject = furnitureObjects.find(
                                        (f) => f.def.id === def.id,
                                    );
                                    App.editFurniture(
                                        currentObject,
                                        (state) => {
                                            if (!state) {
                                                furniture.isActive = false;
                                            }
                                            App.handleFurnitureSpawn();
                                            App.handlers.open_active_furniture_list();
                                        },
                                    );
                                },
                            };
                        });

                    if (!App.ownedFurniture?.length || !list.length) {
                        return App.displayPopup(
                            "You don't own any furniture, purchase some from the mall",
                        );
                    }

                    return App.displayList(list, null, "Add furniture");
                },
            });
        }

        return App.displayList([...list]);
    },
    getOutsideActivityId: function (id = "default") {
        const tempId = `_outsideActivity_${id}`;
        return tempId;
    },
    open_activity_list: function (noIndexReset) {
        if (!noIndexReset) App.temp[App.handlers.getOutsideActivityId()] = 1;

        return Activities.goToActivities({
            activities: [...App.definitions.outside_activities],
            decorators: ({
                parent,
                currentActivityIndex,
                activitiesLength,
            }) => {
                new Object2d({
                    img: "resources/img/background/outside/activities_decor_01.png",
                    x: 0,
                    y: 0,
                    localZ: -2,
                    parent,
                    isRelative: true,
                });
                Prefab.treeBunch({
                    seed: (currentActivityIndex % activitiesLength) * 6943,
                    parent,
                });
                for (let i = 0; i < 2; i++) {
                    new Object2d({
                        img: "resources/img/misc/bush_01.png",
                        x: i == 0 ? "0%" : "100%",
                        y: pRandom.getIntBetween(45, 55),
                        width: 27,
                        localZ: -0.5,
                        parent,
                        isRelative: true,
                    });
                }
            },
        });
    },
    open_devil_town_activity_list: function (noIndexReset) {
        const id = "devilTown";

        // The activity picker uses a one-based index. Gathering is stop 2.
        if (!noIndexReset) App.temp[App.handlers.getOutsideActivityId(id)] = 2;

        let exitConfirmation;
        const confirmExit = (leave) => {
            if (exitConfirmation?.isConnected) return;
            exitConfirmation = App.displayConfirm(
                "Leave the Underworld? Re-entering costs 1 ticket.",
                [
                    { name: "Leave Underworld", onclick: leave },
                    { name: "cancel", class: "back-btn", onclick: () => {} },
                ],
            );
        };

        return Activities.goToActivities({
            activities: [
                {
                    name: "Underworld Exit",
                    image: "resources/img/misc/activity_building_devil_home.png",
                    onEnter: () => App.handlers.open_underworld_menu(),
                    isHome: true,
                },
                // {
                //     name: "Restaurant",
                //     image: 'resources/img/misc/activity_building_devil_restaurant.png',
                //     onEnter: () => App.handlers.go_to_home(),
                //     isHome: true,
                // },
                {
                    name: "Gathering",
                    image: "resources/img/misc/activity_building_devil_gathering.png",
                    onEnter: () => Activities.goToDevilTownGathering(),
                    isHome: true,
                },
                {
                    name: "Clothing Store",
                    image: "resources/img/misc/activity_building_devil_clothing_store.png",
                    onEnter: () => {
                        App.handlers.open_accessory_list({
                            buyMode: true,
                            accessShop: "devilsTown",
                        });
                        return true;
                    },
                    skipUnloading: true,
                },
            ],
            floorImage: "resources/img/misc/devil_walkway_02.png",
            scene: App.scene.devil_town_exterior,
            id,
            confirmExit,
        });
    },
    open_underworld_menu: function () {
        const CURRENCY_NAME = App.constants.UNDERWORLD_TREAT_CURRENCY;
        const CURRENCY_ICON = App.getFoodCSprite(
            App.definitions.food[CURRENCY_NAME]?.sprite,
        );

        const TICKETS_PRICE = 50,
            POTION_PRICE = 200;

        const backFn = () => {
            App.handlers.open_activity_list(true);
        };

        const payWithCustomCurrency = (amt) => {
            const currentAmount = App.pet.inventory.food[CURRENCY_NAME] || 0;
            if (amt > currentAmount) {
                App.displayPopup(`Don't have enough ${CURRENCY_NAME}!`);
                return false;
            }
            App.addNumToObject(App.pet.inventory.food, CURRENCY_NAME, -amt);
            return true;
        };
        const openPurchasableList = (activeIndex) => {
            let sliderInstance;
            const candyAmount = App.pet.inventory.food[CURRENCY_NAME] || 0;

            const foodNames = [
                "life essence",
                "potion of aging up",
                "potion of fulfillment",
                "potion of misbehaving",
                "potion of well behaving",
                "potion of neglect",
                "expression skill potion",
                "logic skill potion",
                "endurance skill potion",
            ];
            const miscItems = [
                {
                    name: "underworld tickets",
                    icon: App.getGenericCSprite(
                        1,
                        App.constants.MISC_SPRITESHEET,
                        App.constants.MISC_SPRITESHEET_DIMENSIONS,
                    ),
                    price: TICKETS_PRICE,
                    ownedAmount: App.pet.inventory.misc["underworld tickets"],
                    onclick: () => {
                        if (payWithCustomCurrency(TICKETS_PRICE)) {
                            App.addNumToObject(
                                App.pet.inventory.misc,
                                "underworld tickets",
                                3,
                            );
                            openPurchasableList(
                                sliderInstance?.getCurrentIndex(),
                            );
                            return false;
                        }
                        return true;
                    },
                },
            ];
            const itemDefs = [
                ...miscItems,
                ...foodNames.map((name) => {
                    const item = App.definitions.food[name];
                    return {
                        ...item,
                        name,
                        icon: App.getFoodCSprite(item.sprite),
                        price: POTION_PRICE,
                        ownedAmount: App.pet.inventory.food[name],
                        onclick: () => {
                            if (payWithCustomCurrency(POTION_PRICE)) {
                                App.addNumToObject(
                                    App.pet.inventory.food,
                                    name,
                                    1,
                                );
                                openPurchasableList(
                                    sliderInstance?.getCurrentIndex(),
                                );
                                return false;
                            }
                            return true;
                        },
                    };
                }),
            ];
            const allItems = [...itemDefs].map((current) => {
                const label = App.translateText(current.name.toUpperCase(), {
                    protectExactName: false,
                });
                return {
                    ...current,
                    shortName: `<div class="icon">${current.icon}</div> <span class="ellipsis">${label}</span>`,
                    name: `
                            ${current.icon}
                            <span>${label}</span>
                            <span>(x${current.ownedAmount || 0})</span>
                            <b class="flex align-center flex-gap-025 justify-center">
                                ${CURRENCY_ICON} <span>X${current.price || 0}</span>
                            </b>
                            ${current.isNew ? App.getBadge("new!") : ""}
                        `,
                };
            });

            sliderInstance = App.displaySlider(
                allItems,
                activeIndex,
                {
                    accept: "Purchase",
                },
                `
                        <div class="flex align-center flex-gap-025">
                            ${CURRENCY_ICON} x${candyAmount}
                        </div>
                    `,
            );

            return sliderInstance;
        };

        return App.displayList(
            [
                {
                    name: `Enter Underworld`,
                    ellipsisLength: 16,
                    onclick: () => {
                        const ownedTickets =
                            App.pet.inventory.misc["underworld tickets"] || 0;
                        const ticketIcon = App.getGenericCSprite(
                            1,
                            App.constants.MISC_SPRITESHEET,
                            App.constants.MISC_SPRITESHEET_DIMENSIONS,
                        );
                        const ticketSpan = `<div class="flex align-center justify-center flex-gap-1 bold">${ticketIcon} Ticket</div>`;
                        if (!ownedTickets) {
                            return App.displayConfirm(
                                `
                                You don't have a
                                ${ticketSpan}
                                purchase some from the shop using
                                <div class="flex align-center justify-center flex-gap-1 bold">${CURRENCY_ICON} ${CURRENCY_NAME}</div>
                                `,
                                [
                                    {
                                        name: "open shop",
                                        onclick: () => {
                                            openPurchasableList();
                                        },
                                    },
                                    {
                                        name: "close",
                                        class: "back-btn",
                                        onclick: () => {},
                                    },
                                ],
                            );
                        }

                        return App.displayConfirm(
                            `Do you want to enter the Underworld? This will cost you x1 ${ticketSpan}`,
                            [
                                {
                                    name: "yes",
                                    onclick: () => {
                                        App.closeAllDisplays();
                                        App.addNumToObject(
                                            App.pet.inventory.misc,
                                            "underworld tickets",
                                            -1,
                                        );
                                        App.handlers.open_devil_town_activity_list();
                                        App.sendAnalytics("enter_underworld");
                                    },
                                },
                                {
                                    name: "no",
                                    class: "back-btn",
                                    onclick: () => {},
                                },
                            ],
                        );
                    },
                },
                {
                    name: `Trick or Treat ${App.getBadge(CURRENCY_ICON, "transparent")}`,
                    onclick: () => {
                        return App.displayPopup(
                            `Double jump to get all <br> ${CURRENCY_ICON} <br> while avoiding <br> <img src="resources/img/misc/bat_01.png"></img>`,
                            false,
                            () =>
                                Activities.trickOrTreatGame(
                                    App.handlers.open_underworld_menu,
                                ),
                        );
                    },
                },
                {
                    name: "Shop",
                    onclick: openPurchasableList,
                },
            ],
            backFn,
        );
    },
    open_rabbitholes_list: function () {
        const words = (text) => App.translateText(text, { protectExactName: false });
        if (!App.temp.rabbitholeTraveledFriends)
            App.temp.rabbitholeTraveledFriends = [];

        const backFn = () => {
            App.handlers.open_activity_list(true);
        };
        return App.displayList(
            [
                ...App.definitions.rabbit_hole_activities
                    .sort((a, b) => b.isNew || 0 - a.isNew || 0)
                    .filter((hole) => !hole.type)
                    .map((hole) => ({
                        name: `
                            <span class="ellipsis">${words(hole.name)}</span>
                            ${App.getBadge(`${hole.isNew ? "New!" : ""} <span> <i class="fa-solid fa-clock fa-xs"></i> ${Math.ceil(hole.duration / 1000 / 60)}</span>`, hole.isNew ? false : "neutral")}
                        `,
                        onclick: () => {
                            const confirmFn = (otherPet) => {
                                App.displayConfirm(
                                    otherPet
                                        ? App.formatPetDialog`Are you sure you want to <b>${words(hole.name)}</b> with <i>${otherPet}</i>? <br><br> ${App.petDefinition} will go out for <b>${words(humanizeExactDuration(hole.duration))}</b>`
                                        : App.formatPetDialog`Are you sure you want to <b>${words(hole.name)}</b>? <br><br> ${App.petDefinition} will go out for <b>${words(humanizeExactDuration(hole.duration))}</b>`,
                                    [
                                        {
                                            name: "yes",
                                            onclick: () => {
                                                App.pet.stats.current_rabbit_hole =
                                                    {
                                                        name: hole.name,
                                                        endTime:
                                                            Date.now() +
                                                            hole.duration,
                                                    };
                                                Activities.goToHomePlanet(
                                                    otherPet,
                                                );
                                                App.save();
                                                App.closeAllDisplays();
                                                App.sendAnalytics(
                                                    "rabbit_hole",
                                                    hole.name,
                                                );
                                            },
                                        },
                                        {
                                            name: "no",
                                            class: "back-btn",
                                            onclick: () => {},
                                        },
                                    ],
                                );
                            };

                            const dialog = App.displayList(
                                [
                                    {
                                        name: `
                                        ${words(hole.name)} ${hole.isNew ? App.getBadge("new!") : ""}
                                        <i>${App.formatPetDialog`for about ${words(humanizeExactDuration(hole.duration))}`}</i>
                                    `,
                                        icon: "lemon",
                                        type: "info",
                                    },
                                    {
                                        _ignore: hole.noAlone,
                                        name: "Alone",
                                        onclick: () => {
                                            confirmFn();
                                            return true;
                                        },
                                    },
                                    {
                                        name: `With a friend`,
                                        onclick: () => {
                                            App.handlers.open_friends_list(
                                                (selectedFriend) => {
                                                    confirmFn(selectedFriend);
                                                },
                                            );
                                            return true;
                                        },
                                    },
                                ],
                                undefined,
                                "Back",
                            );

                            // confirmFn();
                            return true;
                        },
                    })),
                {
                    type: "info",
                    name: App.formatPetDialog`${App.petDefinition} will visit their home planet to do one of <i>Homeworld Getaway</i> activities`,
                },
            ],
            backFn,
        );
    },
    open_friends_list: function (
        onClickOverride,
        customFilter,
        additionalButtons = [],
        getItemLabel,
    ) {
        const friends = customFilter
            ? App.petDefinition.friends.filter(customFilter)
            : App.petDefinition.friends;

        if (!friends.length && !additionalButtons.length) {
            App.displayPopup(
                App.formatPetDialog`${App.petDefinition} doesn't have any friends right now<br><br><small>Visit the park to find new friends</small>`,
                4000,
            );
            return;
        }

        const actionLabel = (label) =>
            App.translateText(label, { protectExactName: false });
        const giftLabel = actionLabel("Give a gift");
        const monsterIcon = `<img class="icon" src="resources/img/misc/devil_icon.png"></img>`;
        const angelIcon = `<img class="icon" src="resources/img/misc/angel_icon.png"></img>`;
        const monsterSpan = App.constants.SPANS.monster;
        const angelSpan = App.constants.SPANS.angel;

        let friendsList;
        const mappedFriendsList = friends.map((friendDef) => {
            const displayName = App.getPetDisplayName(friendDef);
            const name = App.petNameHtml(friendDef) || actionLabel("Unknown");
            const icon = friendDef.getCSprite();
            const gender = App.getPetGenderIcon(friendDef);
            const label = getItemLabel?.(friendDef);

            const getInteractionSet = (set, condition) =>
                condition ? set : [];

            // angel and monster interactions
            const monsterInteractions = [
                {
                    name: `Scare`,
                    onclick: () => {
                        Activities.demon_scare(friendDef);
                        return true;
                    },
                },
                {
                    name: `Whisper`,
                    onclick: () => {
                        Activities.demon_whisper(friendDef);
                        return true;
                    },
                },
                {
                    name: `Place curse`,
                    onclick: () => {
                        if (
                            App.pet.stats.current_hunger <
                            App.pet.stats.max_hunger / 2
                        ) {
                            return App.displayPopup(
                                "You don't have enough energy to do this.",
                            );
                        }

                        App.displayConfirm(
                            App.formatPetDialog`Turn ${friendDef} into a monster?<br>${monsterSpan}`,
                            [
                                {
                                    name: "yes",
                                    onclick: () => {
                                        Activities.ghost_convertOtherPet(
                                            friendDef,
                                            PetDefinition.GHOST_TYPE.devil,
                                        );
                                    },
                                },
                                {
                                    name: "no",
                                    class: "back-btn",
                                    onclick: () => {},
                                },
                            ],
                        );
                        return true;
                    },
                },
            ].map((entry) => ({
                ...entry,
                name: `${monsterIcon} <span style="color: red;">${entry.name}</span>`,
            }));
            const angelInteractions = [
                {
                    name: `Bless`,
                    onclick: () => {
                        Activities.angel_bless(friendDef);
                        return true;
                    },
                },
                {
                    name: `Grant Wish`,
                    onclick: () => {
                        Activities.angel_grantWish(friendDef);
                        return true;
                    },
                },
                {
                    name: `Gift Divinity`,
                    onclick: () => {
                        if (
                            App.pet.stats.current_hunger <
                            App.pet.stats.max_hunger / 2
                        ) {
                            return App.displayPopup(
                                "You don't have enough energy to do this.",
                            );
                        }

                        App.displayConfirm(
                            App.formatPetDialog`Turn ${friendDef} into an angel?<br>${angelSpan}`,
                            [
                                {
                                    name: "yes",
                                    onclick: () => {
                                        Activities.ghost_convertOtherPet(
                                            friendDef,
                                            PetDefinition.GHOST_TYPE.angel,
                                        );
                                    },
                                },
                                {
                                    name: "no",
                                    class: "back-btn",
                                    onclick: () => {},
                                },
                            ],
                        );
                        return true;
                    },
                },
            ].map((entry) => ({
                ...entry,
                name: `${angelIcon} <span style="color: forestgreen;">${entry.name}</span>`,
            }));

            return {
                name: `${icon} ${gender} <span class="ellipsis overflow-hidden"${friendDef.name ? ' translate="no"' : ""}>${name}</span>${label ? ` <small class="whitespace-no-wrap">${label}</small>` : ""}`,
                onclick: () => {
                    const isMonsterGhost =
                        friendDef.stats.is_ghost ===
                        PetDefinition.GHOST_TYPE.devil;
                    const isAngelGhost =
                        friendDef.stats.is_ghost ===
                        PetDefinition.GHOST_TYPE.angel;
                    if (onClickOverride) return onClickOverride(friendDef);
                    const friendActivitiesList = App.displayList([
                        {
                            name: "Friend profile",
                            onclick: () => {
                                const list = UI.genericListContainer();
                                UI.genericListContainerContent(
                                    `
                                        <div class="inner-padding uppercase surface-stylized b-radius-10 flex flex-dir-col flex-gap-2">
                                            <div class="flex flex-dir-col flex-gap-05">
                                                <div class="flex align-center">
                                                    ${icon}
                                                    <div class="flex flex-dir-col overflow-hidden">
                                                        <span class="ellipsis overflow-hidden">${gender} <span class="ellipsis" translate="no">${name}</span></span>
                                                        ${displayName !== friendDef.name && friendDef.name
                                                            ? `<small class="font-x-small ellipsis text-transform-none" translate="no">${App.petNameHtml({ name: friendDef.name })}</small>`
                                                            : ""}
                                                        <small class="font-x-small">${actionLabel(`(${friendDef.getLifeStageLabel()})`)}</small>
                                                    </div>
                                                </div>
                                                <small class="${!(isMonsterGhost || isAngelGhost) ? "hidden" : ""}">
                                                    ${isMonsterGhost ? monsterSpan : ""}
                                                    ${isAngelGhost ? angelSpan : ""}
                                                </small>
                                            </div>
                                            <div class="relative flex flex-dir-row align-center flex-gap-1 mt-6">
                                                <div class="stats-label">Friendship</div>
                                                <b class="outlined-icon flex flex-center" style="width: 18px;">${App.getIcon("smile", true)}</b>
                                                ${App.createProgressbar((friendDef.getFriendship() / 100) * 100).node.outerHTML}
                                            </div>
                                        </div>
                                    `,
                                    list,
                                );
                                return true;
                            },
                        },
                        {
                            _ignore:
                                !friendDef.stats.is_ghost ||
                                friendDef.stats.is_ghost ===
                                    App.pet.stats.is_ghost,
                            name: `${isMonsterGhost ? monsterIcon : angelIcon} <span style="color: ${isMonsterGhost ? "red" : "forestgreen"};">Be converted</span>`,
                            onclick: () => {
                                if (friendDef.stats.player_friendship <= 98) {
                                    const hint = App.formatPetDialog`You need to be best friends with ${friendDef} before asking to transform.`;
                                    return App.displayPopup(
                                        `${hint}<div>${isMonsterGhost ? monsterSpan : angelSpan}</div>`,
                                        3500,
                                    );
                                }

                                return App.displayConfirm(
                                    `Do you want your pet to transform?<br>${isMonsterGhost ? monsterSpan : angelSpan}`,
                                    [
                                        {
                                            name: "yes",
                                            onclick: () => {
                                                Activities.ghost_beConverted(
                                                    friendDef,
                                                    friendDef.stats.is_ghost,
                                                );
                                            },
                                        },
                                        {
                                            name: "no",
                                            class: "back-btn",
                                            onclick: () => {},
                                        },
                                    ],
                                );
                            },
                        },
                        ...getInteractionSet(
                            monsterInteractions,
                            App.pet.stats.is_ghost ===
                                PetDefinition.GHOST_TYPE.devil &&
                                friendDef.stats.is_ghost !==
                                    App.pet.stats.is_ghost,
                        ),
                        ...getInteractionSet(
                            angelInteractions,
                            App.pet.stats.is_ghost ===
                                PetDefinition.GHOST_TYPE.angel &&
                                friendDef.stats.is_ghost !==
                                    App.pet.stats.is_ghost,
                        ),
                        {
                            _ignore:
                                App.petDefinition.lifeStage <
                                    PetDefinition.LIFE_STAGE.adult ||
                                friendDef.lifeStage <
                                    PetDefinition.LIFE_STAGE.adult ||
                                friendDef.stats.is_player_family,
                            name: actionLabel("go on date"),
                            onclick: () => {
                                if (
                                    friendDef.getFriendship() < 60 &&
                                    !App.petDefinition.hasTrait("romantic")
                                ) {
                                    return App.displayPopup(
                                        App.formatPetDialog`${App.petDefinition}'s friendship with ${friendDef} is too low <br><br> they don't want to go on a date.`,
                                        5000,
                                    );
                                }

                                const genderNotice = PocketPetOffline.restrictsPairing(App.petDefinition, App.settings)
                                    ? actionLabel(App.canPair(friendDef)
                                        ? "This friend meets the gender requirement for a proposal."
                                        : "You can go on a date with this friend, but cannot propose.")
                                    : "";
                                App.displayConfirm(
                                    App.formatPetDialog`Do you want to go on a date with ${friendDef}?<br>${icon}` +
                                        (genderNotice ? `<br><small>${genderNotice}</small>` : ""),
                                    [
                                        {
                                            name: actionLabel("yes"),
                                            onclick: () => {
                                                Activities.goOnDate(friendDef);
                                            },
                                        },
                                        {
                                            name: actionLabel("cancel"),
                                            class: "back-btn",
                                            onclick: () => {},
                                        },
                                    ],
                                );

                                return true;
                            },
                        },
                        {
                            name: `Hang out`,
                            onclick: () => {
                                const handleHangout = (
                                    scene,
                                    isPlayerHost = false,
                                ) => {
                                    App.closeAllDisplays();

                                    Activities.talkingSequence({
                                        scene,
                                        otherPetDef: friendDef,
                                        isPlayerHost,
                                    });
                                };

                                const getFriendsHomeScene = (
                                    backgroundOverride,
                                ) => {
                                    if (backgroundOverride) {
                                        return new Scene({
                                            image: backgroundOverride,
                                        });
                                    }

                                    if (friendDef.stats.is_player_family) {
                                        return new Scene({
                                            image: App.scene.parentsHome.image,
                                        });
                                    }

                                    pRandom.save();
                                    pRandom.seed =
                                        parseInt(
                                            `${PetDefinition.getCharCode(friendDef.sprite)}${App.userId}`,
                                        ) * 320;
                                    const sceneBackground = pRandomFromArray(
                                        Object.keys(
                                            App.definitions.room_background,
                                        ).map(
                                            (roomName) =>
                                                App.definitions.room_background[
                                                    roomName
                                                ].image,
                                        ),
                                    );
                                    const scene = new Scene({
                                        image: sceneBackground,
                                    });
                                    pRandom.load();
                                    return scene;
                                };

                                return App.displayList([
                                    {
                                        type: "text",
                                        name: "Where to hang out?",
                                    },
                                    {
                                        name: `friend's home`,
                                        onclick: () =>
                                            handleHangout(
                                                getFriendsHomeScene(),
                                            ),
                                    },
                                    {
                                        name: `your home`,
                                        onclick: () =>
                                            handleHangout(App.scene.home, true),
                                    },
                                    {
                                        name: `the mall`,
                                        onclick: () =>
                                            handleHangout(
                                                getFriendsHomeScene(
                                                    App.scene.mallInterior
                                                        .image,
                                                ),
                                                Boolean(random(0, 1)),
                                            ),
                                    },
                                    {
                                        name: `the beach`,
                                        onclick: () =>
                                            handleHangout(
                                                getFriendsHomeScene(
                                                    App.scene.beach.image,
                                                ),
                                                Boolean(random(0, 1)),
                                            ),
                                    },
                                ]);
                            },
                        },
                        {
                            name: "Invite to play",
                            onclick: () => {
                                App.closeAllDisplays();
                                Activities.invitePlaydate(friendDef);
                            },
                        },
                        {
                            _disable:
                                App.petDefinition.lifeStage <=
                                PetDefinition.LIFE_STAGE.baby,
                            name: "park",
                            onclick: () => {
                                App.closeAllDisplays();
                                Activities.goToPark(friendDef);
                            },
                        },
                        {
                            _disable:
                                App.petDefinition.lifeStage <=
                                PetDefinition.LIFE_STAGE.child,
                            name: giftLabel,
                            onclick: () => {
                                const handleOpenFoodMenu = (type) => {
                                    return App.handlers.open_food_list({
                                        filterType: type,
                                        age: PetDefinition.LIFE_STAGE.adult,
                                        useModeLabel: giftLabel,
                                        useMode: (item) => {
                                            friendDef.increaseFriendship(
                                                Math.floor(item.price / 2.7),
                                            );
                                            Activities.inviteGiveGift(
                                                friendDef,
                                            );
                                            return true;
                                        },
                                    });
                                };

                                return App.displayList([
                                    {
                                        name: "Items",
                                        onclick: () => {
                                            return App.handlers.open_item_list(
                                                null,
                                                null,
                                                (item) => {
                                                    App.pet.inventory.item[
                                                        item.name
                                                    ] -= 1;
                                                    friendDef.increaseFriendship(
                                                        Math.floor(
                                                            item.price / 2.7,
                                                        ),
                                                    );
                                                    Activities.inviteGiveGift(
                                                        friendDef,
                                                    );
                                                },
                                                giftLabel,
                                            );
                                        },
                                    },
                                    {
                                        name: actionLabel("Accessories"),
                                        onclick: () => {
                                            return App.handlers.open_accessory_list(
                                                {
                                                    useModeLabel: giftLabel,
                                                    useMode: (item) => {
                                                        if (
                                                            friendDef.accessories?.includes(
                                                                item.name,
                                                            )
                                                        ) {
                                                            App.displayPopup(
                                                                App.formatPetDialog`${friendDef} already has this accessory!`,
                                                            );
                                                            return false;
                                                        }
                                                        if (item.equipped) {
                                                            App.displayPopup(
                                                                actionLabel("You have to unequip this accessory to be able to gift it."),
                                                            );
                                                            return false;
                                                        }
                                                        friendDef.increaseFriendship(
                                                            Math.floor(
                                                                item.price /
                                                                    2.7,
                                                            ),
                                                        );
                                                        Activities.inviteGiveGift(
                                                            friendDef,
                                                        );
                                                        if (
                                                            friendDef
                                                                .accessories
                                                                ?.length >= 3
                                                        ) {
                                                            friendDef.accessories?.shift();
                                                        }
                                                        friendDef.accessories?.push(
                                                            item.name,
                                                        );
                                                        return true;
                                                    },
                                                },
                                            );
                                        },
                                    },
                                    {
                                        name: `Food`,
                                        onclick: () =>
                                            handleOpenFoodMenu("food"),
                                    },
                                    {
                                        name: `Snacks`,
                                        onclick: () =>
                                            handleOpenFoodMenu("treat"),
                                    },
                                ]);
                            },
                        },
                        {
                            _ignore: friendDef.stats.is_player_family,
                            name: actionLabel("unfriend"),
                            onclick: () => {
                                App.displayConfirm(
                                    App.formatPetDialog`Are you sure you want to unfriend ${friendDef}?<br>${icon}`,
                                    [
                                        {
                                            name: "yes",
                                            onclick: () => {
                                                if (friendDef.stats.is_player_family) return;
                                                const currentFriends = App.petDefinition.friends;
                                                const index = currentFriends.indexOf(friendDef);
                                                if (index === -1) return;

                                                currentFriends.splice(index, 1);
                                                friendsList.close();
                                                friendActivitiesList.close();
                                                App.handlers.open_friends_list();
                                            },
                                        },
                                        {
                                            name: "no",
                                            class: "back-btn",
                                            onclick: () => {},
                                        },
                                    ],
                                );
                                return true;
                            },
                        },
                    ]);
                    return true;
                },
            };
        });

        friendsList = App.displayList([
            ...mappedFriendsList,
            ...additionalButtons,
        ]);
    },
    open_phone: function () {
        App.displayPhoneMenu(
            [
                {
                    _disable:
                        App.petDefinition.lifeStage <=
                        PetDefinition.LIFE_STAGE.baby,
                    name: "Snapmeal",
                    icon: "burger",
                    onclick: () => {
                        let list = [
                            ...App.handlers.open_food_list({
                                buyMode: true,
                                getListOnly: true,
                                filterType: "food",
                                age: PetDefinition.LIFE_STAGE.adult,
                            }),
                            ...App.handlers.open_food_list({
                                buyMode: true,
                                getListOnly: true,
                                filterType: "treat",
                                age: PetDefinition.LIFE_STAGE.adult,
                            }),
                            ...App.handlers
                                .open_food_list({
                                    buyMode: true,
                                    getListOnly: true,
                                    filterType: "food",
                                    allowCookableOnly: true,
                                    age: PetDefinition.LIFE_STAGE.adult,
                                })
                                .filter((item) => item.current.cookableOnly),
                        ]
                            .filter((item) => item.disabled)
                            .map((food) => ({
                                current: {
                                    ...food.current,
                                    price: food.current.cookableOnly
                                        ? Math.floor(food.current.price * 10)
                                        : Math.floor(
                                              food.current.price *
                                                  App.constants
                                                      .PHONE_FOOD_ORDER_MARKUP,
                                          ),
                                },
                                foodName: food.foodName,
                            }));

                        // make list length odd
                        if (list.length % 2 === 0) {
                            list = list.slice(0, -1);
                        }

                        if (!list.length) {
                            return App.displayPopup(
                                "No food is available for delivery today.<br><small>Please come back tomorrow!</small>",
                                5000,
                            );
                        }

                        const getOrders = () =>
                            list.filter((item) => item.current.orderAmount > 0);
                        const getTotalPrice = () =>
                            getOrders().reduce(
                                (acc, { current }) =>
                                    acc + current.price * current.orderAmount,
                                0,
                            );

                        const parentContainer = UI.genericListContainer();
                        const content = UI.create({
                            className: "flex-grid-2x",
                            parent: parentContainer.scrollArea,
                            children: [
                                ...list.map(({ current, foodName }) => ({
                                    _mount: (me) => {
                                        me.innerHTML = `
                                                <div class="pointer-events-none">
                                                    <div class="x2"> ${App.getFoodCSprite(current.sprite)} </div>
                                                    <div class="flex-grid-2x__content ${!current.orderAmount ? "opacity-half" : ""}">
                                                        <span>X</span>
                                                        <span id="order-amount">${current.orderAmount || 0}</span>
                                                    </div>
                                                    <div class="flex-grid-2x__title">
                                                        <small>
                                                            <i>$${current.price}</i>
                                                            ${current.cookableOnly ? "★" : ""}
                                                        </small>
                                                    </div>
                                                </div>
                                            `;
                                    },
                                    componentType: "button",
                                    className: "generic-btn stylized",
                                    onClick: (me) => {
                                        const newOrderAmount =
                                            ((current.orderAmount || 0) + 1) %
                                            4;
                                        current.orderAmount = newOrderAmount;
                                        me._mount();
                                        parentContainer
                                            .querySelector("#submit-order")
                                            ._mount();
                                    },
                                })),
                                {
                                    innerHTML: App.getIcon(
                                        "spinner fa-spin-pulse",
                                        true,
                                    ),
                                    _mount: (me) => {
                                        const totalPrice = getTotalPrice();
                                        me.disabled = !totalPrice;
                                        me.innerHTML = `
                                            <div class="x2">
                                                ${App.getIcon("basket-shopping", true)}
                                            </div>
                                            <div class="flex-grid-2x__content">
                                                $${totalPrice}
                                            </div>
                                        `;
                                        if (totalPrice) {
                                            me.innerHTML +=
                                                App.getBadge(`Order!`);
                                        }
                                    },
                                    componentType: "button",
                                    className:
                                        "generic-btn stylized primary solid",
                                    id: "submit-order",
                                    disabled: true,
                                    onClick: () => {
                                        const totalPrice = getTotalPrice();
                                        return App.displayConfirm(
                                            `Place this order?<br>Order total: <b>$${totalPrice}</b>`,
                                            [
                                                {
                                                    name: "Yes",
                                                    onclick: () => {
                                                        if (
                                                            !App.pay(totalPrice)
                                                        )
                                                            return false;
                                                        getOrders().forEach(
                                                            (order) => {
                                                                App.addNumToObject(
                                                                    App.pet
                                                                        .inventory
                                                                        .food,
                                                                    order.foodName,
                                                                    order
                                                                        .current
                                                                        .orderAmount,
                                                                );
                                                                Missions.done(
                                                                    Missions
                                                                        .TYPES
                                                                        .order_food,
                                                                );
                                                            },
                                                        );
                                                        App.displayPopup(
                                                            `${App.getIcon("check-circle", true)} <br> Thanks for ordering! <br> <small>Your order will arrive shortly!</small>`,
                                                            2500,
                                                            () => {
                                                                App.closeAllDisplays();
                                                                const onEnd =
                                                                    () => {
                                                                        App.displayConfirm(
                                                                            ...GenericUIDef.binaryConfirm(
                                                                                {
                                                                                    text: "Do you want to eat a delivered item right now?",
                                                                                    onAccept:
                                                                                        () => {
                                                                                            App.displayList(
                                                                                                getOrders().map(
                                                                                                    ({
                                                                                                        current,
                                                                                                        foodName,
                                                                                                    }) => ({
                                                                                                        name: `
                                                                                <div class="icon">${App.getFoodCSprite(current.sprite)}</div>
                                                                                <span class="ellipsis">${foodName}</span>
                                                                            `,
                                                                                                        onclick:
                                                                                                            () => {
                                                                                                                App.closeAllDisplays();
                                                                                                                App.pet.feed(
                                                                                                                    current.sprite,
                                                                                                                    current.hunger_replenish ??
                                                                                                                        0,
                                                                                                                    "food",
                                                                                                                    true,
                                                                                                                );
                                                                                                                App.addNumToObject(
                                                                                                                    App
                                                                                                                        .pet
                                                                                                                        .inventory
                                                                                                                        .food,
                                                                                                                    foodName,
                                                                                                                    -1,
                                                                                                                );
                                                                                                            },
                                                                                                    }),
                                                                                                ),
                                                                                                undefined,
                                                                                                "cancel",
                                                                                            );
                                                                                        },
                                                                                },
                                                                            ),
                                                                        );
                                                                    };
                                                                Activities.receiveOrderedFood(
                                                                    onEnd,
                                                                );
                                                            },
                                                        );
                                                    },
                                                },
                                                {
                                                    name: "No",
                                                    class: "back-btn",
                                                    onclick: () => {},
                                                },
                                            ],
                                        );
                                    },
                                },
                            ],
                        });

                        return true;
                    },
                },
                {
                    name: `friends`,
                    icon: "children",
                    isNew: false,
                    onclick: () => {
                        App.handlers.open_friends_list();
                        return true;
                    },
                },
                {
                    _ignore:
                        App.petDefinition.lifeStage >=
                        PetDefinition.LIFE_STAGE.elder,
                    name: App.translateText("have bday", { protectExactName: false }),
                    icon: "cake",
                    onclick: () => {
                        const nextBirthday =
                            App.petDefinition.getNextBirthdayDate();
                        if (moment().isBefore(nextBirthday)) {
                            const remaining = moment(nextBirthday).fromNow(true);
                            return App.displayPopup(
                                App.formatPetDialog`${App.petDefinition} hasn't grown enough to age up<br><br>Time until the next birthday: <b>${remaining}</b>`,
                                5000,
                            );
                        }
                        App.displayConfirm(
                            App.formatPetDialog`This will age up ${App.petDefinition}<br>Are you sure?`,
                            [
                                {
                                    name: "yes",
                                    onclick: () => {
                                        Activities.birthday();
                                        App.sendAnalytics(
                                            "age_up",
                                            App.petDefinition.lifeStage,
                                        );
                                    },
                                },
                                {
                                    name: "no",
                                    class: "back-btn",
                                    onclick: () => {},
                                },
                            ],
                        );
                    },
                },
                {
                    _disable:
                        App.petDefinition.lifeStage <=
                        PetDefinition.LIFE_STAGE.child,
                    name: `social`,
                    icon: "users",
                    isNew: false,
                    onclick: () => {
                        App.handlers.open_social_media();
                        return true;
                    },
                },
                {
                    _disable:
                        App.petDefinition.lifeStage <=
                        PetDefinition.LIFE_STAGE.baby,
                    name: `vacation`,
                    icon: "umbrella-beach",
                    onclick: () => {
                        const price = 250;
                        const { goToVacation } = Activities;
                        App.displayConfirm(
                            App.formatPetDialog`Are you sure you want to send ${App.petDefinition} on a vacation? <br> it will cost you $${String(price)} and ${App.petDefinition} will stay there until you decide to end their vacation <hr> <b>while on vacation, ${App.petDefinition}'s needs will not drop</b>`,
                            [
                                {
                                    name: App.formatPetDialog`Start vacation ($${String(price)})`,
                                    onclick: () => {
                                        const commitFn = () => {
                                            goToVacation(
                                                Activities.seaVacation,
                                            );
                                            App.sendAnalytics("go_on_vacation");
                                            App.definitions.achievements.go_to_vacation_x_times.advance();
                                            App.save();
                                        };

                                        if (!App.pay(price)) return;
                                        if (App.animals?.list?.length) {
                                            App.displayPopup(
                                                "Your animal(s) will be taken care of while you are away!",
                                                5000,
                                                commitFn,
                                            );
                                        } else commitFn();
                                    },
                                },
                                {
                                    name: "no",
                                    class: "primary solid",
                                    onclick: () => {},
                                },
                            ],
                        );
                        return true;
                    },
                },
                {
                    name:
                        App.petDefinition.lifeStage <=
                        PetDefinition.LIFE_STAGE.child
                            ? `abandon`
                            : `move out`,
                    icon: "suitcase-rolling",
                    onclick: () => {
                        const { moveOut } = Activities;
                        App.displayConfirm(
                            App.formatPetDialog`Send this pet back to their home planet?<br>${App.petDefinition.getAvatar()}<br>They will move out and you'll receive a fresh new egg to raise.`,
                            [
                                {
                                    name: `yes`,
                                    onclick: () => {
                                        App.displayConfirm(`Are you sure you want to send your pet away?`, [
                                            {
                                                name: "yes, move out",
                                                onclick: () => {
                                                    moveOut(
                                                        App.petDefinition
                                                            .lifeStage <=
                                                            PetDefinition
                                                                .LIFE_STAGE
                                                                .child,
                                                    );
                                                    App.sendAnalytics(
                                                        "move_out",
                                                    );
                                                },
                                            },
                                            {
                                                name: "no",
                                                class: "back-btn",
                                                onclick: () => {},
                                            },
                                        ]);
                                    },
                                },
                                {
                                    name: "no",
                                    class: "back-btn",
                                    onclick: () => {},
                                },
                            ],
                        );
                        return true;
                    },
                },
            ],
            null,
            "Phone",
        );
    },
    open_social_media: function () {
        if (!App.temp.seenSocialMediaPosts) {
            App.temp.seenSocialMediaPosts = 0;
        }
        const socialText = (text) => App.translateText(text, { protectExactName: false });
        const displayName = (pet) => {
            const label = document.createElement("span");
            label.setAttribute("translate", "no");
            label.textContent = App.getPetDisplayName(pet);
            return label;
        };
        function showPost(petDefinition, noMood, isSelfPost) {
            if (!isSelfPost) {
                App.temp.seenSocialMediaPosts += 1;
            }

            if (App.temp.seenSocialMediaPosts >= 12 && !isSelfPost) {
                return App.displayPopup(
                    socialText("There are no more social media posts, comeback later!"),
                );
            }

            Missions.done(Missions.TYPES.check_social_post);

            let post = document
                .querySelector(".cloneables .post-container")
                .cloneNode(true);
            document.querySelector(".screen-wrapper").appendChild(post);
            post.style.display = "";

            document.querySelector(".post-profile-icon").innerHTML =
                `${petDefinition.getCSprite()}`;

            let postDrawer = new Drawer(
                post.querySelector(".post-canvas"),
                96,
                96,
            );
            const postText = post.querySelector(".post-text");
            let caption;

            setTimeout(() => postDrawer.draw());
            const close = () => {
                post.remove();
            };
            // App.toggleGameplayControls(false, close);
            post.querySelector(".post-close").onclick = close;
            post.querySelector(".post-next").onclick = () => {
                close();
                showRandomPost();
            };
            const postLikeElement = post.querySelector(".post-like");
            postLikeElement.onclick = () => {
                if (postLikeElement.classList.contains("liked")) return;
                postLikeElement.classList.add("liked");
                petDefinition.increaseFriendship(random(1, 4) * 0.1);
            };
            if (isSelfPost) {
                post.querySelector(".post-next").remove();
                postLikeElement.remove();
            }

            let homeBackground = App.scene.home.image;
            if (petDefinition !== App.petDefinition)
                homeBackground = randomFromArray(
                    Object.keys(App.definitions.room_background).map(
                        (roomName) =>
                            App.definitions.room_background[roomName].image,
                    ),
                );

            const background = new Object2d({
                drawer: postDrawer,
                img: homeBackground,
                x: 0,
                y: 0,
                width: 96,
                height: 96,
            });

            const characterPositions = ["50%", "20%", "80%"],
                characterSpritePoses = [1, 11, 14, 8, 2, 12];

            const character = new Object2d({
                drawer: postDrawer,
                spritesheet: {
                    ...petDefinition.spritesheet,
                    cellNumber: randomFromArray(characterSpritePoses),
                },
                // image: App.pet.image.cloneNode(),
                // img: petDefinition.sprite,
                image: App.preloadedResources[petDefinition.sprite],
                x: randomFromArray(characterPositions),
                y: 55 + (petDefinition.spritesheet.offsetY * 2 || 0),
            });

            post.querySelector(".post-header").replaceChildren(displayName(petDefinition));

            switch (App.pet.state) {
                default:
                    const [
                        text,
                        pose,
                        backgroundImg,
                        backgroundSpritesheetDef,
                    ] = randomFromArray(App.definitions.tweets.generic);
                    caption = text;
                    if (pose) character.spritesheet.cellNumber = pose; // pose
                    if (backgroundImg) background.setImg(backgroundImg); // background
                    if (backgroundSpritesheetDef)
                        background.spritesheet = backgroundSpritesheetDef;
            }

            if (!noMood) {
                if (App.pet.hasMoodlet("hungry")) {
                    caption = "Can go for a bite #hungy";
                    character.spritesheet.cellNumber = 4;
                    background.setImg(homeBackground);
                }
                if (App.pet.hasMoodlet("sleepy")) {
                    caption = "battery low, need a nap!";
                    character.spritesheet.cellNumber = 4;
                    background.setImg(homeBackground);
                }
                if (App.pet.hasMoodlet("bored")) {
                    caption = "Anyone wanna talk? #bored";
                    character.spritesheet.cellNumber = 4;
                    background.setImg(homeBackground);
                }
                if (App.pet.hasMoodlet("sick")) {
                    caption = "Not feeling too good... #tummyache";
                    if (App.pet.stats.has_toothache) {
                        caption =
                            "Ate way too much snacks... #toothache";
                    }
                    character.spritesheet.cellNumber = 4;
                    background.setImg(homeBackground);
                }
            }
            postText.setAttribute("translate", "no");
            postText.textContent = socialText(caption);
        }

        const showRandomPost = () => {
            App.petDefinition.stats.current_fun += random(0, 5);
            switch (random(0, 2, 3)) {
                case 0:
                    App.pet.stats.current_expression += 0.5;
                    break;
                case 1:
                    App.pet.stats.current_endurance += 0.5;
                    break;
                case 2:
                    App.pet.stats.current_logic += 0.5;
                    break;
            }
            let otherPetDef;
            if (App.petDefinition.friends && App.petDefinition.friends.length) {
                otherPetDef = randomFromArray(App.petDefinition.friends);
            } else {
                otherPetDef = App.getRandomPetDef();
            }
            showPost(otherPetDef, true);
        };

        App.displayList([
            {
                name: socialText("make post"),
                onclick: () => {
                    App.petDefinition.stats.current_fun += random(1, 5);
                    App.pet.stats.current_expression += 0.5;
                    showPost(App.petDefinition, null, true);
                    return true;
                },
            },
            {
                name: socialText("explore posts"),
                onclick: () => {
                    showRandomPost();
                    return true;
                },
            },
            {
                name: socialText("find friends"),
                onclick: () => {
                    const seed = App.getDayId(true);
                    let potentialFriends = new Array(8)
                        .fill(undefined)
                        .map((spot, i) =>
                            App.getRandomPetDef(
                                App.petDefinition.lifeStage,
                                seed + i * 128,
                            ),
                        );
                    App.displayGrid([
                        ...potentialFriends.map((otherPetDef) => {
                            return {
                                name: `${otherPetDef.getFullCSprite()}`,
                                class: "bg-bef-1",
                                onclick: () => {
                                    const recipient = displayName(otherPetDef).outerHTML;
                                    App.displayConfirm(
                                        `Send a friend request to this pet?<br><b>${otherPetDef.getCSprite()} ${recipient}</b>`,
                                        [
                                            {
                                                name: "yes",
                                                onclick: () => {
                                                    let willAcceptFriendRequest =
                                                        random(0, 1) === 1;
                                                    if (
                                                        App.petDefinition.hasTrait(
                                                            "charismatic",
                                                        )
                                                    )
                                                        willAcceptFriendRequest = true;
                                                    if (
                                                        App.petDefinition.hasTrait(
                                                            "lucky",
                                                        )
                                                    )
                                                        willAcceptFriendRequest =
                                                            Boolean(
                                                                random(0, 3),
                                                            );
                                                    const sender = displayName(App.petDefinition).outerHTML;
                                                    if (
                                                        !willAcceptFriendRequest
                                                    ) {
                                                        App.displayPopup(
                                                            `${recipient} <b style="color: #ff6e74">declined</b> ${sender}'s friend request.`,
                                                        );
                                                        return;
                                                    }
                                                    let state =
                                                        App.petDefinition.addFriend(
                                                            otherPetDef,
                                                        );
                                                    if (state) {
                                                        App.displayPopup(
                                                            `${recipient} <b style="color: #87cf00">accepted</b> ${sender}'s friend request.`,
                                                        );
                                                        App.pet.stats.current_expression += 2;
                                                    } else
                                                        App.displayPopup(
                                                            `${sender} is already friends with ${recipient}!`,
                                                        );
                                                },
                                            },
                                            {
                                                name: "no",
                                                class: "back-btn",
                                                onclick: () => {},
                                            },
                                        ],
                                    );
                                    return true;
                                },
                            };
                        }),
                        {
                            name: '<i class="fa-solid fa-arrow-left back-sound"></i>',
                            class: "back-sound",
                            onclick: () => {},
                        },
                    ]);
                    return true;
                },
            },
            {
                name: socialText("send message"),
                onclick: () => {
                    App.handlers.open_friends_list((friendDef) => {
                        if (friendDef.sentMessage) {
                            App.displayPopup(
                                App.formatPetDialog`${App.petDefinition} shouldn't spam ${friendDef}'s inbox!`,
                                3000,
                            );
                            return;
                        }

                        App.displayPrompt(
                            false,
                            [
                                {
                                    name: "send",
                                    onclick: (value) => {
                                        const generator =
                                            new MessageAnswerGenerator(
                                                friendDef,
                                            );
                                        generator.deserialize(STORIES.a0);
                                        const { isProfane, answer } =
                                            generator.generateAnswer(value);

                                        friendDef.sentMessage = true;
                                        App.pet.stats.current_expression += 0.2;
                                        if (isProfane)
                                            friendDef.increaseFriendship(
                                                -random(0, 2),
                                            );
                                        else friendDef.increaseFriendship(10);

                                        const dialog = App.displayConfirm(
                                            ...GenericUIDef.singleConfirm(
                                                `${UIComponent.PetDefMessageHead({ friendDef })}
                                                    <q class="pocket-message-answer"></q>`,
                                            ),
                                        );
                                        App.renderStoryText(
                                            dialog.querySelector(".pocket-message-answer"),
                                            answer,
                                            { sentence: true, protectedText: [value], speakers: [App.getPetDisplayName(friendDef)] },
                                        );
                                    },
                                },
                                {
                                    name: "cancel",
                                    onclick: () => {},
                                    class: "back-btn",
                                },
                            ],
                            null,
                            "textarea",
                            `enter your message for ${App.getPetDisplayName(friendDef)}`,
                        );
                    });
                    return true;
                },
            },
        ]);
    },
    open_school_activity_list: function () {
        const backFn = () => {
            App.handlers.open_activity_list(true);
        };

        const getFlipCardsDifficulty = (stat) => {
            if (stat < 6) {
                return {
                    activeCards: 1,
                    maxCards: 4,
                    maxAttempts: 2,
                };
            } else if (stat < 15) {
                return {
                    activeCards: 1,
                    maxCards: 8,
                    maxAttempts: 3,
                };
            } else if (stat <= 30) {
                return {
                    activeCards: 1,
                    maxCards: 12,
                    maxAttempts: 3,
                };
            } else if (stat <= 60) {
                return {
                    activeCards: 2,
                    maxCards: 12,
                };
            } else {
                return {
                    activeCards: 3,
                    maxCards: 12,
                    maxAttempts: 5,
                };
            }
        };

        const countClassVisit = (payload) => {
            if (
                App.pet.stats.schoolClassesToday >=
                App.constants.SCHOOL.maxClassesPerDay
            ) {
                App.handlers.show_attended_school_limit_message();
                return true;
            }
            App.pet.stats.schoolClassesToday += 1;
            console.log(App.pet.stats.schoolClassesToday);
            App.pet.stats.current_discipline += random(1, 4);
            return payload();
        };

        const startClassGame = (text, payload) => {
            App.displayPopup(text, 2000, () => countClassVisit(payload));
        };

        const flipCardsDescription = `Keep track of cards with the ${App.getIcon("star", true)} symbol and select them after the shuffle!`;

        return App.displayList(
            [
                {
                    name: `${App.getIcon("special:expression")} Expression`,
                    onclick: () => {
                        return App.displayList([
                            {
                                name: "Tune Practice",
                                onclick: () => {
                                    startClassGame(
                                        "Remember the order the blocks light up, and recreate it when the light turns on!",
                                        () =>
                                            Activities.school_ExpressionGame({
                                                onEndFn: (pts) => {
                                                    if (
                                                        App.petDefinition.hasTrait(
                                                            "artistic",
                                                        )
                                                    )
                                                        pts *= 1.5;
                                                    if (
                                                        App.petDefinition.hasTrait(
                                                            "slowLearner",
                                                        )
                                                    )
                                                        pts *= 0.75;
                                                    App.pet.stats.current_expression +=
                                                        pts;
                                                },
                                            }),
                                    );
                                },
                            },
                            {
                                name: "Flip Cards",
                                onclick: () =>
                                    startClassGame(flipCardsDescription, () =>
                                        Activities.school_CardShuffleGame({
                                            ...getFlipCardsDifficulty(
                                                App.pet.stats
                                                    .current_expression,
                                            ),
                                            skillIcon: "special:expression",
                                            onEndFn: (pts) => {
                                                if (
                                                    App.petDefinition.hasTrait(
                                                        "artistic",
                                                    )
                                                )
                                                    pts *= 1.5;
                                                if (
                                                    App.petDefinition.hasTrait(
                                                        "slowLearner",
                                                    )
                                                )
                                                    pts *= 0.75;
                                                App.pet.stats.current_expression +=
                                                    pts;
                                            },
                                        }),
                                    ),
                            },
                        ]);
                    },
                },
                {
                    name: `${App.getIcon("special:logic")} Logic`,
                    onclick: () => {
                        return App.displayList([
                            {
                                name: "Track",
                                onclick: () =>
                                    startClassGame(
                                        `Keep track of the card with the ${App.getIcon("star", true)} symbol and select it after the shuffle!`,
                                        () =>
                                            Activities.school_CardShuffleGame({
                                                activeCards: 1,
                                                maxCards: 4,
                                                swapDelay: 200,
                                                maxSwaps: 10,
                                                maxAttempts: 1,
                                                skillIcon: "special:logic",
                                                onEndFn: (pts) => {
                                                    if (
                                                        App.petDefinition.hasTrait(
                                                            "logical",
                                                        )
                                                    )
                                                        pts *= 1.5;
                                                    if (
                                                        App.petDefinition.hasTrait(
                                                            "slowLearner",
                                                        )
                                                    )
                                                        pts *= 0.75;
                                                    App.pet.stats.current_logic +=
                                                        pts;
                                                },
                                            }),
                                    ),
                            },
                            {
                                name: "Flip Cards",
                                onclick: () =>
                                    startClassGame(flipCardsDescription, () =>
                                        Activities.school_CardShuffleGame({
                                            ...getFlipCardsDifficulty(
                                                App.pet.stats.current_logic,
                                            ),
                                            skillIcon: "special:logic",
                                            onEndFn: (pts) => {
                                                if (
                                                    App.petDefinition.hasTrait(
                                                        "logical",
                                                    )
                                                )
                                                    pts *= 1.5;
                                                if (
                                                    App.petDefinition.hasTrait(
                                                        "slowLearner",
                                                    )
                                                )
                                                    pts *= 0.75;
                                                App.pet.stats.current_logic +=
                                                    pts;
                                            },
                                        }),
                                    ),
                            },
                        ]);
                    },
                },
                {
                    name: `${App.getIcon("special:endurance")} Endurance`,
                    onclick: () => {
                        return App.displayList([
                            {
                                name: "Skipping Rope",
                                onclick: () => {
                                    startClassGame(
                                        "Jump at the perfect time to avoid touching the rope!",
                                        () =>
                                            Activities.school_EnduranceGame({
                                                onEndFn: (pts) => {
                                                    if (
                                                        App.petDefinition.hasTrait(
                                                            "athletic",
                                                        )
                                                    )
                                                        pts *= 1.5;
                                                    if (
                                                        App.petDefinition.hasTrait(
                                                            "slowLearner",
                                                        )
                                                    )
                                                        pts *= 0.75;
                                                    App.pet.stats.current_endurance +=
                                                        pts;
                                                },
                                            }),
                                    );
                                },
                            },
                            {
                                name: "Flip Cards",
                                onclick: () =>
                                    startClassGame(flipCardsDescription, () =>
                                        Activities.school_CardShuffleGame({
                                            ...getFlipCardsDifficulty(
                                                App.pet.stats.current_endurance,
                                            ),
                                            skillIcon: "special:endurance",
                                            onEndFn: (pts) => {
                                                if (
                                                    App.petDefinition.hasTrait(
                                                        "athletic",
                                                    )
                                                )
                                                    pts *= 1.5;
                                                if (
                                                    App.petDefinition.hasTrait(
                                                        "slowLearner",
                                                    )
                                                )
                                                    pts *= 0.75;
                                                App.pet.stats.current_endurance +=
                                                    pts;
                                            },
                                        }),
                                    ),
                            },
                        ]);
                    },
                },
            ],
            backFn,
        );
    },
    open_mall_activity_list: function () {
        const hasNewMainDecor = Object.keys(
            App.definitions.room_background,
        ).some((key) => {
            const room = App.definitions.room_background[key];
            if (room.type) return false;
            const isUnlocked = room.unlockKey
                ? App.getRecord(room.unlockKey)
                : true;
            const conditionMet = room.condition ? room.condition() : true;
            return (
                room.isNew && isUnlocked && !room.isCraftable && conditionMet
            );
        });
        const hasNewKitchenDecor = Object.keys(
            App.definitions.room_background,
        ).some((key) => {
            const room = App.definitions.room_background[key];
            if (room.type !== "kitchen") return false;
            const isUnlocked = room.unlockKey
                ? App.getRecord(room.unlockKey)
                : true;
            return room.isNew && isUnlocked && !room.isCraftable;
        });
        const hasNewBathroomDecor = Object.keys(
            App.definitions.room_background,
        ).some((key) => {
            const room = App.definitions.room_background[key];
            if (room.type !== "bathroom") return false;
            const isUnlocked = room.unlockKey
                ? App.getRecord(room.unlockKey)
                : true;
            return room.isNew && isUnlocked && !room.isCraftable;
        });
        const hasNewAccessory = Object.keys(App.definitions.accessories).some(
            (key) => {
                const accessory = App.definitions.accessories[key];
                const isUnlocked = accessory.unlockKey
                    ? App.getRecord(accessory.unlockKey)
                    : true;
                const accessShopExclusive = accessory.accessShop;
                return (
                    accessory.isNew &&
                    isUnlocked &&
                    !accessory.isCraftable &&
                    !accessShopExclusive
                );
            },
        );
        const hasNewItem = Object.keys(App.definitions.item).some((key) => {
            const isUnlocked = App.definitions.item[key].unlockKey
                ? App.getRecord(App.definitions.item[key].unlockKey)
                : true;
            return App.definitions.item[key].isNew && isUnlocked;
        });
        const hasNewFurniture = Object.keys(App.definitions.furniture).some(
            (key) => {
                const furniture = App.definitions.furniture[key];
                const isUnlocked = furniture.unlockKey
                    ? App.getRecord(furniture.unlockKey)
                    : true;
                return furniture.isNew && isUnlocked && !furniture.isCraftable;
            },
        );
        const hasPendingLuckyTicket =
            App.getRecord("last_lucky_ticket") !== App.getDayId();

        const backFn = () => {
            if (App.temp.purchasedMallItem) {
                App.temp.purchasedMallItem = false;
                App.closeAllDisplays();
                Activities.receivePurchasedItems(() =>
                    App.handlers.open_activity_list(true),
                );
            } else {
                App.handlers.open_activity_list(true);
            }
        };

        const getWeight = (item) => {
            if (item._disable) return -1;
            return item.priority || 0;
        };
        const activities = [
            {
                name: `buy items ${hasNewItem ? App.getBadge("new!") : ""}`,
                onclick: () => {
                    App.handlers.open_item_list(true);
                    return true;
                },
            },
            {
                name: `buy accessories ${hasNewAccessory ? App.getBadge("new!") : ""}`,
                onclick: () => {
                    App.handlers.open_accessory_list({ buyMode: true });
                    return true;
                },
            },
            {
                name: `redécor room ${hasNewMainDecor ? App.getBadge("new!") : ""}`,
                onclick: () => {
                    const createFilterFn = (type) => {
                        return (e) => e.type === type && !e.isCraftable;
                    };
                    return App.displayList([
                        {
                            name: `living room ${hasNewMainDecor ? App.getBadge("new!") : ""}`,
                            onclick: () => {
                                return App.displayList([
                                    {
                                        name: `Pre-furnished ${hasNewMainDecor ? App.getBadge("new!") : ""}`,
                                        onclick: () =>
                                            App.handlers.open_room_background_list(
                                                false,
                                                createFilterFn(),
                                            ),
                                    },
                                    {
                                        name: `Customizable ${hasNewMainDecor ? App.getBadge("new!") : ""}`,
                                        onclick: () =>
                                            App.handlers.open_room_background_list(
                                                true,
                                                createFilterFn(),
                                            ),
                                    },
                                    {
                                        type: "info",
                                        name: "Place up to 5 furniture items of your choosing in customizable rooms.",
                                    },
                                ]);
                            },
                        },
                        {
                            name: `bathroom ${hasNewBathroomDecor ? App.getBadge("new!") : ""}`,
                            onclick: () =>
                                App.handlers.open_room_background_list(
                                    false,
                                    createFilterFn("bathroom"),
                                ),
                        },
                        {
                            name: `kitchen ${hasNewKitchenDecor ? App.getBadge("new!") : ""}`,
                            onclick: () =>
                                App.handlers.open_room_background_list(
                                    false,
                                    createFilterFn("kitchen"),
                                ),
                        },
                    ]);
                },
            },
            {
                name: `Buy furniture ${hasNewFurniture ? App.getBadge("new!") : ""}`,
                onclick: () => {
                    App.handlers.open_furniture_list();
                    return true;
                },
            },
            {
                name: `<span style="color: #4e36d3;">${App.getIcon("ticket")} Lucky Ticket</span> ${hasPendingLuckyTicket ? App.getBadge("", "circle red pulse") : ""}`,
                priority: 2,
                _disable: !hasPendingLuckyTicket,
                onclick: () => {
                    App.displayPopup(
                        `<div class="bold whitespace-no-wrap">${App.getIcon("ticket", true)} Lucky Ticket</div>One free scratch per day!`,
                        3000,
                        () =>
                            Activities.openScratchCard({
                                onEndCallback: () => {
                                    App.setRecord(
                                        "last_lucky_ticket",
                                        App.getDayId(),
                                    );
                                    App.handlers.open_mall_activity_list();
                                },
                            }),
                    );
                },
            },
        ].sort((a, b) => getWeight(b) - getWeight(a));

        App.displayList(activities, backFn);
    },
    open_market_menu: function () {
        const backFn = () => {
            App.handlers.open_activity_list(true);
        };

        const hasNewFood = Object.keys(App.definitions.food).some((key) => {
            const definition = App.definitions.food[key];
            if (definition.type) return;
            return definition.isNew;
        });
        const hasNewTreat = Object.keys(App.definitions.food).some((key) => {
            const definition = App.definitions.food[key];
            if (definition.type !== "treat") return;
            return definition.isNew;
        });
        const hasNewMed = Object.keys(App.definitions.food).some((key) => {
            const definition = App.definitions.food[key];
            if (definition.type !== "med") return;
            return definition.isNew;
        });

        App.displayList(
            [
                {
                    name: `purchase food ${hasNewFood ? App.getBadge("new!") : ""}`,
                    onclick: () => {
                        App.handlers.open_food_list({
                            buyMode: true,
                            filterType: "food",
                        });
                        return true;
                    },
                },
                {
                    name: `purchase snacks ${hasNewTreat ? App.getBadge("new!") : ""}`,
                    onclick: () => {
                        App.handlers.open_food_list({
                            buyMode: true,
                            filterType: "treat",
                        });
                        return true;
                    },
                },
                {
                    name: `purchase meds ${hasNewMed ? App.getBadge("new!") : ""}`,
                    onclick: () => {
                        App.handlers.open_food_list({
                            buyMode: true,
                            filterType: "med",
                        });
                        return true;
                    },
                },
                {
                    name: `purchase seeds`,
                    onclick: () => {
                        App.handlers.open_seed_list(true);
                        return true;
                    },
                },
                {
                    name: `sell`,
                    onclick: () => {
                        App.handlers.open_sell_list();
                        return true;
                    },
                },
                {
                    name: `Shop stock changes daily, so check back often for new offers!`,
                    type: "info",
                },
            ],
            backFn,
        );
    },
    open_sell_list: function () {
        App.displayList([
            {
                name: "food",
                onclick: () => {
                    App.handlers.open_food_list({ sellMode: true });
                    return true;
                },
            },
            {
                name: "You can sell special items (★) for more than the market price",
                type: "info",
            },
        ]);
    },
    open_game_list: function () {
        const tutorialDisplayTime = 2000;
        const backFn = () => {
            App.handlers.open_activity_list(true);
        };

        const list = [
            {
                _disable:
                    App.petDefinition.lifeStage < PetDefinition.LIFE_STAGE.teen,
                name: `fruit collector`,
                onclick: () => {
                    App.displayPopup(
                        `Pickup as many fruits as you can before the timer runs out!`,
                        tutorialDisplayTime,
                        () => Activities.islandCollectionGame(),
                    );
                    return false;
                },
            },
            {
                _disable:
                    App.petDefinition.lifeStage <
                    PetDefinition.LIFE_STAGE.child,
                name: `food knowledge`,
                onclick: () => {
                    App.displayPopup(
                        `Guess the food's name from its silhouette!`,
                        tutorialDisplayTime,
                        () => Activities.foodKnowledgeGame(),
                    );
                    return false;
                },
            },
            {
                _disable:
                    App.petDefinition.lifeStage <
                    PetDefinition.LIFE_STAGE.child,
                name: `picture puzzle`,
                onclick: () => {
                    App.displayPopup(
                        `Slide each piece into the correct position to complete the picture!`,
                        tutorialDisplayTime,
                        () => Activities.imagePuzzleGame(),
                    );
                    return false;
                },
            },
            {
                _disable:
                    App.petDefinition.lifeStage <
                    PetDefinition.LIFE_STAGE.child,
                name: `guess the number`,
                onclick: () => {
                    App.displayPopup(
                        `Try guessing the correct number!`,
                        tutorialDisplayTime,
                        () => Activities.guessTheNumberGame(),
                    );
                    return false;
                },
            },
            {
                _disable:
                    App.petDefinition.lifeStage < PetDefinition.LIFE_STAGE.teen,
                name: `leaves`,
                onclick: () => {
                    App.displayPopup(
                        `Clear out all the leaves before the timer runs out!`,
                        tutorialDisplayTime,
                        () => Activities.leavesGame(),
                    );
                    return false;
                },
            },
            {
                _disable:
                    App.petDefinition.lifeStage <
                    PetDefinition.LIFE_STAGE.child,
                name: `flags`,
                onclick: () => {
                    const image = `
                        <div class="flex justify-center">
                            <img src="resources/img/ui/flags.png"></img>
                        </div>
                        `;
                    App.displayPopup(
                        `Tap when both flags are facing down! ${image}`,
                        tutorialDisplayTime,
                        () => Activities.flagsGame(),
                    );
                    return false;
                },
            },
            {
                name: `crop match`,
                onclick: () => {
                    App.displayPopup(
                        `Memorize the sequence of crops as they appear!`,
                        tutorialDisplayTime,
                        () => Activities.plantMatchingGame(),
                    );
                    return false;
                },
            },
            {
                _disable:
                    App.petDefinition.lifeStage <
                    PetDefinition.LIFE_STAGE.child,
                name: `pet grooming`,
                onclick: () => {
                    App.displayPopup(
                        `Press the wash icon <i class="fa-solid fa-hands-wash"></i> as much as possible before the timer runs out!`,
                        tutorialDisplayTime,
                        () => Activities.dogWashingGame(),
                    );
                    return false;
                },
            },
            {
                name: `mimic`,
                onclick: () => {
                    const imgPath = "resources/img/ui/";
                    const images = `
                        <div class="flex justify-center">
                            <img src="${imgPath}facing_left.png"></img>
                            <img src="${imgPath}facing_center.png"></img>
                            <img src="${imgPath}facing_right.png"></img>
                        </div>
                        `;
                    App.displayPopup(
                        `Try to predict your opponents next stance ${images} and mimic them!`,
                        tutorialDisplayTime,
                        () => Activities.opponentMimicGame(),
                    );
                    return false;
                },
            },
            {
                name: `catch`,
                onclick: () => {
                    App.displayPopup(
                        `Catch as much <img src="resources/img/misc/heart_particle_01.png"></img> while avoiding <img src="resources/img/misc/falling_poop.png"></img>`,
                        tutorialDisplayTime,
                        () => Activities.fallingStuffGame(),
                    );
                    return false;
                },
            },
            {
                _disable:
                    App.petDefinition.lifeStage <
                    PetDefinition.LIFE_STAGE.child,
                name: "rod rush",
                onclick: () => {
                    App.displayPopup(
                        `Stop the pointer at the perfect time!`,
                        tutorialDisplayTime,
                        () => Activities.barTimingGame(),
                    );
                    return false;
                },
            },
            // {
            //     name: 'guess game (wip)',
            //     onclick: () => {
            //         // return Activities.guessGame();
            //     }
            // },
        ];

        list.sort((a, b) => Boolean(a._disable) - Boolean(b._disable));

        App.displayList(list, backFn);
    },
    open_battle_screen: function () {
        Battle.start();
    },
    shell_button: function (buttonNumber) {
        document.body.classList.add("button-mode");

        if (
            App.disableGameplayControls &&
            Boolean(App.gameplayControlsOverwrite)
        ) {
            if (!App.haveAnyDisplays()) {
                App.gameplayControlsOverwrite();
                App.vibrate();
            }
        }

        let justOpened = false;
        if (!App.haveAnyDisplays()) {
            justOpened = App.handlers.open_main_menu();
        }

        if (!justOpened) App.handleShellButton(buttonNumber);

        App.vibrate();
    },
    sleep: function () {
        App.pet.sleep();
        App.save();
    },
    clean: function () {
        // todo: this belongs in activities
        App.pet.stopMove();
        App.pet.triggerScriptedState("idle", App.INF, false, true);
        App.pet.x = 20;
        App.pet.y = App.scene.home.petY;
        App.toggleGameplayControls(false);
        Missions.done(Missions.TYPES.clean_room);

        const getDraggedWithMop = (object2d, size) => {
            let dragStart;
            if (object2d.x <= mop.x + mop.width) {
                object2d.x = mop.x + mop.width;
                if (!dragStart) dragStart = App.time;
                object2d.setState?.(
                    App.time - dragStart < 500
                        ? "shocked"
                        : App.pet.stats.has_poop_out
                          ? "idle"
                          : "mild_uncomfortable",
                );
            }
        };

        const poopObjects = App.drawer.selectObjects("poop");
        const miscObjects = App.drawer.selectObjects(["falling_leaf"]);

        const mop = new Object2d({
            image: App.preloadedResources["resources/img/misc/cleaner.png"],
            x: -100,
            y: 0,
            z: 100,
            rotation: -90,
            width: 96,
            height: 96,
            opacity: 0.9,
            onDraw: function (me) {
                Object2d.animations.flip(me);
                this.x += 0.08 * App.deltaTime;

                getDraggedWithMop(
                    App.pet,
                    App.petDefinition.spritesheet.cellSize,
                );
                poopObjects.forEach((poop) => getDraggedWithMop(poop));
                miscObjects.forEach((object) => getDraggedWithMop(object));
                App.spawnedAnimals?.forEach((animal) =>
                    getDraggedWithMop(animal),
                );

                if (App.scene.home?.grimeOverlay) {
                    const grimeClipX = Math.max(this.x + mop.width, 0);
                    App.scene.home.grimeOverlay.clip = [
                        [grimeClipX, 0],
                        [App.scene.home.grimeOverlay.image.width, 0],
                        [
                            App.scene.home.grimeOverlay.image.width,
                            App.scene.home.grimeOverlay.image.height,
                        ],
                        [grimeClipX, App.scene.home.grimeOverlay.image.height],
                    ];
                }

                if (this.x >= mop.width / 1.5) {
                    me.hidden = true;
                    App.pet.setState("idle");

                    App.fadeScreen({
                        middleFn: () => {
                            App.pet.stopScriptedState();
                            me.removeObject();
                            App.toggleGameplayControls(true);
                            App.pet.x = "50%";
                            App.pet.playCheeringAnimationIfTrue(
                                App.pet.stats.has_poop_out,
                                () => {},
                            );
                            App.pet.stats.has_poop_out = false;
                            poopObjects.forEach((poop) => poop.removeObject());
                            App.spawnedAnimals?.forEach(
                                (animal) => (animal.x = `${random(20, 80)}%`),
                            );
                            if (App.scene.home?.grimeOverlay) {
                                App.scene.home.grimeOverlay.clip = false;
                            }
                        },
                    });
                }
            },
        });
    },
    receive_friend_call: function (
        friendDef = randomFromArray(App.petDefinition.friends),
    ) {
        if (!friendDef) return;

        const callQuote = (text) =>
            `<q>${App.translateText(text, { protectExactName: false })}</q>`;
        const getCallConfig = () => {
            let screenContent = UIComponent.PetDefMessageHead({
                friendDef,
            });
            let onAccept;

            switch (random(0, 1)) {
                case 0:
                    const hangOutLocation = randomFromArray([
                        "park",
                        "mall",
                        "game center",
                    ]);
                    screenContent += callQuote(`Do you want to go hang out at the ${hangOutLocation}?`);
                    onAccept = () => {
                        let hangOutScene = App.scene.park;
                        if (hangOutLocation === "mall")
                            hangOutScene = App.scene.mallInterior;
                        if (hangOutLocation === "game center")
                            hangOutScene = App.scene.arcade_game01;
                        Activities.talkingSequence({
                            isPlayerHost: false,
                            otherPetDef: friendDef,
                            scene: hangOutScene,
                        });
                    };
                    break;
                default:
                    screenContent += callQuote("Can I come over to hang out?");
                    onAccept = () => {
                        Activities.talkingSequence({
                            isPlayerHost: true,
                            otherPetDef: friendDef,
                        });
                    };
            }

            return {
                screenContent,
                onAccept,
            };
        };

        const config = getCallConfig();

        let autoStopTimeout;
        const ringingPhoneElement = document.querySelector(".ringing-phone");
        const playRingingSound = () =>
            App.playSound("resources/sounds/call_01.mp3", true);
        const phoneRingSoundInterval = setInterval(() => {
            playRingingSound();
            App.vibrate();
        }, 2000);
        const stopRinging = () => {
            clearInterval(phoneRingSoundInterval);
            clearTimeout(autoStopTimeout);
            autoStopTimeout = false;
            hidePhoneElement();
        };
        const showPhoneElement = () => {
            UI.show(ringingPhoneElement);
        };
        const hidePhoneElement = () => {
            UI.hide(ringingPhoneElement);
        };

        playRingingSound();
        showPhoneElement();
        ringingPhoneElement.onclick = () => {
            stopRinging();
            App.playSound("resources/sounds/ui_click_06.ogg", true);
            App.displayConfirm(
                ...GenericUIDef.binaryConfirm({
                    text: config.screenContent,
                    onAccept: () => {
                        App.queueEvent(config.onAccept);
                    },
                }),
            );
        };
        autoStopTimeout = setTimeout(
            stopRinging,
            App.constants.ONE_SECOND * (random(9, 14) - 0.5),
        );
    },
};
