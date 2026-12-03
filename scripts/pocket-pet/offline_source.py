"""Remove Tamaweb's upstream online features from the pinned source."""
import re


def cut(code, start, end):
    first = code.find(start)
    last = code.find(end, first + len(start))
    if first < 0 or last < 0:
        raise ValueError(f"Missing pinned source markers: {start!r} to {end!r}")
    return code[:first] + code[last:]


def localize_source(path, code):
    if path == "src/App.js":
        for start, end in (
            ("        // rudder stack", "        // periodic update"),
            ("    routes: {", "    async init()"),
            ("    initRudderStack:", "    registerInputUpdates:"),
            ("        window.onbeforeunload = function", "        let resizeEventTimeout;"),
            ("    sendSessionEvent:", "    applySettings:"),
            ("    getUidUI:", "    getFavoriteItemUI:"),
            ("    sendAnalytics:", "    installAsPWA:"),
            ("    apiService:", "};\n\nwindow.addEventListener"),
        ):
            code = cut(code, start, end)
        code = code.replace("    installAsPWA:", "    // Local activities still call this upstream event hook.\n"
                            "    sendAnalytics() {},\n    installAsPWA:", 1)
        code = code.replace("`Do you want to install <b>Tamaweb</b> as an app?`",
                            '"Do you want to install this game as an app?"')
        code = re.sub(r"^.*\bApp\.sendErrorLog\(.*\n", "", code, flags=re.M)
        code = re.sub(r"^    sessionId:.*\n", "", code, flags=re.M)
        code = code.replace("ONLINE_FOOD_ORDER_MARKUP", "PHONE_FOOD_ORDER_MARKUP")
    elif path == "src/Main.js":
        code = re.sub(r"^.*\bApp\.sendErrorLog\(.*\n", "", code, flags=re.M)
        code = code.replace("    const stack = reason?.stack || false;\n", "")
    elif path == "src/app/handlers.js":
        code = cut(code, "    open_hubchi_search:", "    show_onboarding:")
        item = "                {\n"
        code = cut(code, item + '                    name: `send feedback`,',
                   '                { type: "separator" },\n                {\n                    _disable: true,\n                    name: `Version')
        code = cut(code, item + "                    _disable:\n                        App.petDefinition.lifeStage <=\n"
                   "                            PetDefinition.LIFE_STAGE.baby || !navigator?.onLine,",
                   item + "                    _disable:\n                        App.petDefinition.lifeStage <=\n"
                   '                        PetDefinition.LIFE_STAGE.baby,\n                    name: "Snapmeal",')
        code = cut(code, item + "                    name: `friend codes`,",
                   '            ],\n            null,\n            "Phone",')
        code = re.sub(r"App\.handlers\.open_friends_list\(null, null, \[.*?\]\);",
                      "App.handlers.open_friends_list();", code, count=1, flags=re.S)
        code = code.replace("this will reset your pets, achievements, online id and everything else!",
                            "This will clear your pets, achievements, and other game data.")
        code = code.replace("ONLINE_FOOD_ORDER_MARKUP", "PHONE_FOOD_ORDER_MARKUP")
        code = re.sub(r'^ *<a href="\$\{App\.routes\.DISCORD\}".*\n', "", code, flags=re.M)
        code = re.sub(r'^ *App\.sendAnalytics\(\s*"online_food_order",\s*totalPrice,\s*\);\n',
                      "", code, flags=re.M)
    elif path == "src/Activities.js":
        code = cut(code, "    static onlineHubTransition(", "    static encounter(")
    elif path == "src/app/scene.js":
        code = cut(code, "    online_hub:", "    garden:")
    elif path == "src/Missions.js":
        code = re.sub(r"^ *(?:online_interact|visit_online_hub):[^\n]+\n", "", code, flags=re.M)
        code = code.replace(
            "        if(data?.current) this.current = data?.current;",
            "        const saved = data?.current;\n"
            "        if (Array.isArray(saved))\n"
            "            this.current = saved.filter(mission => Object.hasOwn(this.TYPES, mission?.type));"
        )
        code = code.replace(
            "        this.refreshIfNeeded();\n    },\n    done:",
            "        this.refreshIfNeeded();\n"
            "        if (saved?.length && !this.current.length) this.refresh(true);\n    },\n    done:",
            1,
        )
        code = code.replace("    refresh: function(){", "    refresh: function(keepProgress = false){", 1)
        code = code.replace("        this.currentStep = 0;", "        if (!keepProgress) this.currentStep = 0;", 1)
    elif path == "src/Definitions.js":
        code = re.sub(r"^ *onlineShopAccessible: true,\n", "", code, flags=re.M)
        code = re.sub(r"^ *\[.*resources/img/background/house/online_hub_01\.png.*\],\n",
                      "", code, flags=re.M)
    elif path in ("resources/data/SpriteDefinitions.js", "resources/data/SoundDefinitions.js"):
        code = re.sub(r"^ *[^\n]*online_hub_(?:01(?:_front)?\.png|transition_01\.ogg)[^\n]*\n",
                      "", code, flags=re.M)
    return code


def use_local_media(path, code):
    changes = {
        "src/App.js": (
            ('return this.resourceOverrides[res.replace(location.href, "")] || res;',
             'return PocketHost.asset(this.resourceOverrides[res.replace(location.href, "")] || res);'),
            ('Object.keys(config).forEach((key) => (audioElement[key] = config[key]));',
             'Object.assign(audioElement, { ...config, src: PocketHost.asset(config.src) });'),
        ),
        "src/Main.js": (("fetch(path)", "fetch(PocketHost.asset(path))"),),
        "src/Drawer.js": (("img.src = entity.image;", "img.src = PocketHost.asset(entity.image);"),),
        "src/Activities.js": (
            ("patternImage.src = 'resources/img/ui/lucky_ticket_pattern.png';",
             "patternImage.src = PocketHost.asset('resources/img/ui/lucky_ticket_pattern.png');"),
        ),
        "src/Utils.js": (("image.src = imageUrl;", "image.src = PocketHost.asset(imageUrl);"),),
    }
    for original, replacement in changes.get(path, ()):
        if original not in code:
            raise ValueError(f"Missing media loading hook in {path}: {original}")
        code = code.replace(original, replacement, 1)
    return code


def keep_media(path):
    return path not in {
        "resources/img/background/house/online_hub_01.png",
        "resources/img/misc/online_hub_01_front.png",
        "resources/sounds/online_hub_transition_01.ogg",
    }
