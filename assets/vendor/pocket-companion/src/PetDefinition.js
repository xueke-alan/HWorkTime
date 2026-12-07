class PetDefinition {
    // sprite data
    spritesheet = {
        cellNumber: 0,
        cellSize: 32,
        rows: 4,
        columns: 4,
    };

    // metadata
    birthday = new Date();
    lastBirthday = new Date();
    animations = {
        idle: {
            start: 1,
            end: 2,
            frameTime: 500
        },
        idle_side: {
            start: 9,
            end: 10,
            frameTime: 500
        },
        idle_uncomfortable: {
            start: 4,
            end: 5,
            frameTime: 500,
        },
        idle_side_uncomfortable: {
            start: 12,
            end: 13,
            frameTime: 1000,
        },
        moving: {
            start: 10,
            end: 12,
            frameTime: 100,
            // sound: {
            //     file: 'walk_01.ogg',
            //     interval: 2,
            // },
        },
        talking: {
            start: 10,
            end: 11,
            frameTime: 100,
            // sound: {
            //     file: 'walk_01.ogg',
            //     interval: 2,
            // },
        },
        sitting: {
            start: 14,
            end: 15,
            frameTime: 300
        },
        uncomfortable: {
            start: 4,
            end: 6,
            frameTime: 500,
            sound: {
                file: 'sad.ogg',
                interval: 2,
            },
        },
        mild_uncomfortable: {
            start: 4,
            end: 5,
            frameTime: 500,
        },
        angry: {
            start: 6,
            end: 7,
            frameTime: 500,
            sound: {
                file: 'angry.ogg',
                interval: 2,
            },
        },
        eating: {
            start: 14,
            end: 16,
            frameTime: 250,
            sound: {
                file: 'eat.ogg',
                interval: 2,
            },
        },
        shocked: {
            start: 7,
            end: 8,
            frameTime: 250,
            sound: {
                file: 'shock.ogg',
                interval: 0, // plays once
            },
            objects: [
                {
                    img: 'resources/img/misc/thought_exclaim.png',
                    x: 0, y: 0,
                    onDraw: (me) => {
                        me.mimicParent();
                        const halfCellSize = me.parent.spritesheet.cellSize / 2;
                        const scale = me.scale || 1;
                        me.x += (halfCellSize - me.image.naturalWidth / 2) * scale;
                        me.y -= (halfCellSize + 4 + (me.parent.spritesheet.offsetY || 0)) * scale;
                        me.z = me.parent.z + 0.1;
                    },
                    interval: 2,
                }
            ]
        },
        shocked_without_sound: {
            start: 7,
            end: 8,
            frameTime: 250,
        },
        blush: {
            start: 8,
            end: 9,
            frameTime: 250,
            sound: {
                file: 'blush.ogg',
                interval: 0, // plays once
            },
            objects: [
                {
                    onDraw: (me) => {
                        if(me.firstSpawn) return;
                        me.firstSpawn = true;
                        for(let i = 0; i < 3; i++){
                            const offsetX = random(0, me.parent.spritesheet.cellSize);
                            const rotation = ((me.parent.spritesheet.cellSize/2) - offsetX) * -2;
                            new Object2d({
                                parent: me.parent,
                                img: `resources/img/misc/heart_particle_0${random(1, 2)}.png`,
                                x: 0,
                                y: 0,
                                z: me.parent.z,
                                localZ: 2,
                                scale: 3,
                                opacity: 1,

                                offsetX, offsetY: random(-3, 2),
                                rotation,
                                animationFloat: 0,
                                animationSpeed: 0.005,
                                animationStr: clamp(Math.random(), 0.2, 0.5),
                                onDraw: (heart) => {
                                    heart.mimicParent(['scale', 'opacity']);

                                    heart.animationFloat = (heart.animationFloat + (heart.animationSpeed * App.deltaTime)) % Math.PI;
                                    const animationFloat = Math.sin(heart.animationFloat) * heart.animationStr;

                                    heart.x += heart.offsetX - heart.image.naturalWidth/2;
                                    heart.y -= (animationFloat * 4) + heart.offsetY + (heart.parent.spritesheet.offsetY || 0);

                                    heart.scale = 0.5 + animationFloat;

                                    heart.opacity -= 0.001 * App.deltaTime;
                                    if(heart.opacity <= 0) {
                                        heart.removeObject();
                                    }
                                }
                            })
                        }
                    },
                    interval: 2,
                }
            ]
        },
        cheering: {
            start: 2,
            end: 4,
            frameTime: 250,
            sound: {
                file: 'cheer.ogg',
                interval: 2,
            },
        },
        cheering_with_icon: {
            start: 2,
            end: 4,
            frameTime: 250,
            // sound: {
            //     file: 'cheer.ogg',
            //     interval: 2,
            // },
            objects: [
                {
                    img: 'resources/img/misc/happy_icon.png',
                    x: 10, y: 10, z: 8,
                    interval: 2,
                }
            ]
        },
        jumping: {
            start: 2,
            end: 3,
            frameTime: 250,
        },
        refuse: {
            start: 4,
            end: 7,
            frameTime: 300,
            sound: {
                file: 'refuse.ogg',
                interval: 2,
            },
        },
        sleeping: {
            start: 16,
            end: 17,
            frameTime: 1000,
        },
        kissing: {
            start: 12,
            end: 14,
            frameTime: 250,
        },
        battle: {
            start: 1,
            end: 3,
            frameTime: 350 + Math.random() * 250,
        },
        open_mouth: {
            start: 3,
            end: 4,
            frameTime: 250,
        }
    }
    stats = PocketPetOffline.createStats(Date.now(), random);
    friends = [];
    family = [];
    deceasedPredecessors = [];
    inventory = {
        food: {
            'bread': 10,
            'pizza': 2,
            'paster': 2,
            'lollipop': 3,
            'cupcake': 3,
            'medicine': 2,
        },
        item: { 'rattle': 1 },
        accessory: {},
        harvests: {}, seeds: {}, misc: {},
    }
    accessories = [];
    traits = [];

    constructor(config) {
        if(config){
            const { stats, fixedGenderKey, ...properties } = config;
            Object.assign(this, properties);
            Object.assign(this.stats, stats);
            if (config.sprite && !config.nameParts && !stats?.gender) {
                this.stats.gender = PocketPetOffline.genderForIdentity(fixedGenderKey ?? config.sprite);
            }
        }

        this.prepareSprite();
    }

    getSpritesheetDefinition(){
        if(this.spritesheet) {
            this.spritesheet = {
                ...this.spritesheet
            }
        }
        this.spritesheet = this.spritesheetDefinitions[this.lifeStage + ''];
    }

    serializables = [
        'name',
        'nameOrigin',
        'nameParts',
        'stats',
        'inventory',
        'friends',
        'family',
        'sprite',
        'birthday',
        'lastBirthday',
        'accessories',
        'deceasedPredecessors',
        'spriteSkin',
        'traits',
        'petId',
        'restrictPartnerGender',
        'evolutionMode',
        'evolutionFate',
        'fortuneViews',
    ];
    serializeStats(noStringify){
        let s = {};
        this.serializables.forEach(serializable => {
            if(serializable === 'stats'){
                s['stats'] = { // todo: for testing, might want to revert
                    gold: this.stats.gold,
                    current_bladder: this.stats.current_bladder,
                    current_fun: this.stats.current_fun,
                    current_hunger: this.stats.current_hunger,
                    current_sleep: this.stats.current_sleep,
                    current_health: this.stats.current_health,
                    current_cleanliness: this.stats.current_cleanliness,
                    current_death_tick: this.stats.current_death_tick,
                    has_poop_out: this.stats.has_poop_out,
                    is_sleeping: this.stats.is_sleeping,
                    is_egg: this.stats.is_egg,
                    egg_hatch_at: this.stats.egg_hatch_at,
                    is_player_family: this.stats.is_player_family,
                    player_friendship: this.stats.player_friendship,
                    is_at_parents: this.stats.is_at_parents,
                    parent_care_until: this.stats.parent_care_until,
                    is_at_vacation: this.stats.is_at_vacation,
                    is_dead: this.stats.is_dead,
                    current_want: this.stats.current_want,
                    current_care: this.stats.current_care,
                    should_care_increase: this.stats.should_care_increase,
                    used_toilet: this.stats.used_toilet,
                    is_potty_trained: this.stats.is_potty_trained,
                    current_rabbit_hole: this.stats.current_rabbit_hole,
                    is_revived_once: this.stats.is_revived_once,
                    last_eaten: this.stats.last_eaten,
                    schoolClassesToday: this.stats.schoolClassesToday,
                    lastSchoolClassLimitReset: this.stats.lastSchoolClassLimitReset,
                    has_received_school_invite: this.stats.has_received_school_invite,
                    current_expression: this.stats.current_expression,
                    current_logic: this.stats.current_logic,
                    current_endurance: this.stats.current_endurance,
                    current_discipline: this.stats.current_discipline,
                    last_time_praise_given: this.stats.last_time_praise_given,
                    last_time_misbehave_attempted: this.stats.last_time_misbehave_attempted,
                    is_misbehaving: this.stats.is_misbehaving,
                    has_received_school_invite: this.stats.has_received_school_invite,
                    gender: this.stats.gender,
                    is_ghost: this.stats.is_ghost,
                    has_toothache: this.stats.has_toothache,
                    favorites: this.stats.favorites,
                }
                return;
            }

            switch(serializable){
                case "friends":
                    s['friends'] = this.friends.map(friendDef => {
                        const minimizedPetDef = App.minimalizePetDef(friendDef.serializeStats(true));
                        return {
                            ...minimizedPetDef,
                            stats: {
                                ...minimizedPetDef.stats,
                                player_friendship: friendDef.stats.player_friendship,
                                is_player_family: friendDef.stats.is_player_family,
                                is_ghost: friendDef.stats.is_ghost,
                                player_sent_letter: friendDef.stats.player_sent_letter,
                            }
                        };
                    })
                    return;
                case "birthday":
                case "lastBirthday":
                    s[serializable] = new Date(this[serializable]).getTime();
                    return;
            }
            s[serializable] = this[serializable];
        });

        return s;
        if(noStringify) return s;
        return JSON.stringify(s);
    }
    loadStats(json){
        this.serializables.forEach(serializable => {
            if (serializable === 'nameParts') {
                if (json.name) this.nameParts = getGeneratedNameParts(json);
                return;
            }
            if (serializable === 'evolutionFate' || serializable === 'fortuneViews') {
                this[serializable] = json[serializable];
                return;
            }
            if(!json[serializable]) return;

            // if(serializable == 'lastBirthday' || serializable == 'birthday'){
            //     return;
            // }

            if(typeof json[serializable] === 'object'){
                Object.assign(this[serializable], json[serializable]);
            } else {
                this[serializable] = json[serializable];
            }
        });

        // changing psuedo pet defs to real ones
        if(this.friends.length) {
            this.friends = this.friends.map(friend => {
                let def = new PetDefinition().loadStats(friend);
                def.friends = [];
                return def;
            });
        }

        this.prepareSprite();

        return this;
    }
    setStats(stats){
        Object.assign(this.stats, stats);
        return this;
    }
    maxStats(){
        this.stats.current_hunger = 100;
        this.stats.current_fun = 100;
        this.stats.current_sleep = 100;
        this.stats.current_health = 100;
        this.stats.current_bladder = 100;
        this.stats.current_cleanliness = 100;
        this.stats.current_death_tick = 100;
        this.stats.has_poop_out = false;
        this.stats.is_dead = false;
        this.stats.is_misbehaving = false;
        this.stats.current_discipline = 100;
        this.stats.current_care = 3;
    }

    loadAccessories(accessories){
        if(accessories) this.accessories = accessories;
        return this;
    }

    increaseFriendship(value){
        if(!value) value = random(5, 10);

        let finalValue = value;
        if(value > 0){
            if(this.hasTrait('charismatic')) finalValue *= 1.75;
            if(this.hasTrait('introvert')) finalValue *= 0.4;
        }

        if(!this.stats.player_friendship) this.stats.player_friendship = finalValue;
        else this.stats.player_friendship += finalValue;

        this.stats.player_friendship = clamp(this.stats.player_friendship, 1, 100);
    }

    getFriendship(){
        if(!this.stats.player_friendship)
            this.increaseFriendship(random(2, 8));
        return this.stats.player_friendship;
    }

    getLifeStage(){
        return PetDefinition.getLifeStage(this.sprite);
    }

    getLifeStageLabel(){
        return PetDefinition.getLifeStageLabel(this.getLifeStage())
    }

    prepareSprite(){
        this.lifeStage = this.getLifeStage();
        this.getSpritesheetDefinition();
    }

    getNextBirthdayDate(){
        const m = moment(this.lastBirthday);
        switch(this.lifeStage){
            case PetDefinition.LIFE_STAGE.baby:
                return m.add(App.constants.MANUAL_AGE_HOURS_BABY, 'hours');
            case PetDefinition.LIFE_STAGE.child:
                return m.add(App.constants.MANUAL_AGE_HOURS_CHILD, 'hours');
            case PetDefinition.LIFE_STAGE.teen:
                return m.add(App.constants.MANUAL_AGE_HOURS_TEEN, 'hours');
            case PetDefinition.LIFE_STAGE.adult:
                return m.add(App.constants.MANUAL_AGE_HOURS_ADULT, 'hours');
        }
        return false;
    }

    getNextAutomaticBirthdayDate(){
        const birthday = PocketPetOffline.nextBirthday(this.lifeStage, this.birthday);
        return birthday === false ? false : moment(birthday);
    }

    ageUp(isNpc){
        const evolutions = this.getPossibleEvolutions(isNpc);
        if(!evolutions) return false;

        this.sprite = randomFromArray(evolutions);
        this.spriteSkin = false;

        this.lastBirthday = new Date();
        this.prepareSprite();
        if (!isNpc) PocketPetOffline.syncEvolutionFate(this);

        this.friends?.forEach(friendDef => {
            if(friendDef.ageUp) friendDef.ageUp(true);
        })

        if(!isNpc){
            this.developTrait();
        }

        if(this.lifeStage === PetDefinition.LIFE_STAGE.elder)
            this.stats.has_toothache = false;

        return true;
    }

    getPossibleEvolutions(isNpc, returnAll){
        return PocketPetOffline.evolveChoices(this, App.settings, random, {
            npc: Boolean(isNpc),
            playerStage: App.petDefinition?.getLifeStage(),
            all: Boolean(returnAll),
            stage: this.lifeStage,
            fallbackSprite: () => App.getRandomPetDef(this.lifeStage)?.sprite,
        });
    }

    hasFriend(friendDef){
        const parts = getGeneratedNameParts(friendDef);
        return this.friends.some(friend => {
            if (friend === friendDef) return true;
            if (friend.name !== friendDef.name || friend.sprite !== friendDef.sprite) return false;
            const existing = getGeneratedNameParts(friend);
            return !existing || !parts || (existing.root === parts.root && existing.suffix === parts.suffix);
        });
    }

    addFriend(friendDef, friendship){
        if (this.hasFriend(friendDef)) return false;
        friendDef.petId ||= PocketPetOffline.newPetId();
        this.friends.push(friendDef);
        friendDef.increaseFriendship(friendship);
        return true;
    }

    getCSprite(noMargin, sprite = this.spriteSkin || this.sprite){
        const className = PetDefinition.getSpriteClassName(this);
        return PetDefinition.generateCSprite(sprite, noMargin, className);
    }

    getFullCSprite(sprite = this.spriteSkin || this.sprite){
        const className = PetDefinition.getSpriteClassName(this);
        return PetDefinition.generateFullCSprite(sprite, null, className);
    }

    getAvatar(){
        return `<div class="persona-avatar">${this.getCSprite(true)} <span translate="no">${App.petNameHtml(this)}</span></div>`
    }

    getParents(){
        if(!this.friends.length) return false;

        let parents = this.friends.filter(friendDef => friendDef.stats.is_player_family);
        if(!parents.length) return false;

        return parents;
    }

    refreshWant(currentTry = 1, existingCurrentCategory, forced){
        if(currentTry > 48 && !forced) {
            console.error('Failed to pick a want:', {existingCurrentCategory, forced})
            return;
        }

        const {current_want} = this.stats;

        if(current_want.type){ // has unfulfilled want
            this.clearWant(false);
        }

        const possibleCategories = [
            'food',
            'snack',
            'playdate',
            'item',
            'minigame',
            // 'park',
            // 'redecor',
            // 'accessory',
        ]

        if(App.pet.hasMoodlet('hungry')){
            possibleCategories.push('hungry', 'hungry', 'hungry');
        }
        if(App.petDefinition.hasTrait('charismatic')){
            possibleCategories.push('playdate', 'playdate', 'playdate');
        }
        if(App.petDefinition.hasTrait('introvert')){
            possibleCategories.splice(possibleCategories.indexOf('playdate'), 1);
        }
        if(App.petDefinition.hasTrait('treasurer')){
            possibleCategories.push('item', 'item', 'item');
        }
        if(App.petDefinition.hasTrait('gamer')){
            possibleCategories.push('minigame', 'minigame', 'minigame');
        }

        const currentCategory = /* 'minigame' ||  */existingCurrentCategory || randomFromArray(possibleCategories);

        switch(currentCategory){
            case "food": // item is food name
                const wantedFood = randomFromArray(Object.keys(App.definitions.food));
                const wantedFoodDef = App.definitions.food[wantedFood];
                if(
                    ('age' in wantedFoodDef
                    && !wantedFoodDef.age.includes(this.lifeStage) )
                    || ['med', 'treat'].includes(wantedFoodDef.type)
                ) return this.refreshWant(++currentTry, currentCategory);
                current_want.type = App.constants.WANT_TYPES.food;
                current_want.item = wantedFood;
                break;
            case "snack": // item is food name
                const wantedSnack = randomFromArray(Object.keys(App.definitions.food));
                const wantedSnackDef = App.definitions.food[wantedSnack];
                if(
                    ('age' in wantedSnackDef
                    && !wantedSnackDef.age.includes(this.lifeStage) )
                    || !['treat'].includes(wantedSnackDef.type)
                ) return this.refreshWant(++currentTry, currentCategory);
                current_want.type = App.constants.WANT_TYPES.food;
                current_want.item = wantedSnack;
                break;
            case "playdate": // item is friend index
                if(!this.friends.length) return this.refreshWant(++currentTry);
                const wantedFriendIndex = random(0, this.friends.length - 1);
                current_want.type = App.constants.WANT_TYPES.playdate;
                current_want.item = wantedFriendIndex;
                break;
            case "item": // item is item name
                const appropriateItems = Object.keys(App.definitions.item)
                    .map(itemName => ({name: itemName, ...App.definitions.item[itemName]}))
                    .filter(item => !item.age || item.age?.includes(App.petDefinition.lifeStage))
                    .map(item => item.name)
                const wantedItem = randomFromArray(appropriateItems);
                current_want.type = App.constants.WANT_TYPES.item;
                current_want.item = wantedItem;
                break;
            case "minigame": // item is not used
                current_want.type = App.constants.WANT_TYPES.minigame;
                current_want.item = true;
                break;
        }

        current_want.appearTime = App.fullTime;
        current_want.next_refresh_ms = App.fullTime += (1000 * 60 * random(20, 60)); // 30-60 min

        console.log(current_want);
    }
    clearWant(fulfilled){
        const {current_want} = this.stats;
        console.log('want cleared', {fulfilled});
        current_want.type = null;
        current_want.item = null;
        current_want.appearTime = null;
        current_want.pendingFulfilled = fulfilled;

        if(fulfilled){
            this.stats.current_fun += random(30, 50);
            this.stats.current_discipline += random(0, 3);
            this.adjustCare(true);
            Missions.done(Missions.TYPES.fulfill_want);
        } else {
            if(!random(0, 4)) this.adjustCare(false);
        }
    }
    checkWant(condition, type){
        if(!condition || type !== this.stats.current_want.type) return false;

        this.clearWant(true);
        return true;
    }
    getWantName(){
        switch(this.stats.current_want.type){
            case App.constants.WANT_TYPES.item:
            case App.constants.WANT_TYPES.food:
                return this.stats.current_want.item;
            case App.constants.WANT_TYPES.playdate:
                return App.getPetDisplayName(this.friends?.at(this.stats.current_want.item)) || "Friend";
            case App.constants.WANT_TYPES.minigame:
                return "Game Center";
        }
        return "Unknown";
    }
    adjustCare(add){
        PocketPetOffline.adjustCare(this.stats, add ? 1 : -1);
    }
    getCharHash(){
        const sprite = this.sprite.split('/').at(-1) || this.sprite;
        return hashCode(sprite);
    }
    hasTrait(key){
        return this?.traits?.includes?.(key)
    }
    developTrait(traitKey, ignoreCountLimitation){
        const trait = traitKey || PocketPetOffline.chooseTrait(
            this.traits, random, ignoreCountLimitation, App.definitions.traits
        );
        if(!trait) return console.warn('Could not generate new trait:', traitKey || trait);

        this.traits.push(trait);
        console.log(this, 'Developed new trait:', trait);
    }
    removeTrait(traitName){
        const traitIndex = this.traits?.indexOf(traitName);
        const hasTrait = traitIndex !== -1;
        if(!hasTrait) return console.warn(`Doesn't have ${traitName} trait.`);
        this.traits?.splice(traitIndex, 1);
        return true;
    }
    checkFavorite(key, type){
        // babies can't develop favorites
        if(this.lifeStage <= PetDefinition.LIFE_STAGE.baby) return;

        const existingFavorite = this.stats?.favorites[type];

        if(existingFavorite){
            // small chance to develop a new favorite, replacing the old one
            const isNewFavorite = this.tryDevelopFavorite({ key, type, chance: 1 });
            if(isNewFavorite) return true;

            return key === existingFavorite;
        }

        return this.tryDevelopFavorite({ key, type });
    }
    tryDevelopFavorite({ key, type, chance = 6 }){
        pRandom.save();
        const hash = hashCode(`fav_${type}_${key}`);
        pRandom.seed = this.getCharHash() + hash;
        const isFavorite = pRandom.getPercent(chance);

        if(isFavorite){
            this.stats.favorites[type] = key;

            const currentPet = App.drawer.selectObjects('pet').find(pet => pet?.petDefinition === this);
            App.queueEvent(() => currentPet?.showThought('thought_favorite'));

            console.log(`Developed new favorite ${type}: ${key}`);
        }

        pRandom.load();
        return isFavorite;
    }
    isFavorite(key, type){
        const existingFavorite = this.stats?.favorites[type];
        if(!existingFavorite) return false;
        return key === existingFavorite;
    }
    resetFavorites() {
        this.stats.favorites = {};
    }

    spritesheetDefinitions = {
        [PetDefinition.LIFE_STAGE.baby]: { // baby
            cellNumber: 1,
            cellSize: 16,
            rows: 4,
            columns: 4,
            offsetY: 8,
        },
        [PetDefinition.LIFE_STAGE.child]: { // child
            cellNumber: 1,
            cellSize: 24,
            rows: 4,
            columns: 4,
            offsetY: 4,
        },
        [PetDefinition.LIFE_STAGE.teen]: { // teen
            cellNumber: 1,
            cellSize: 24,
            rows: 4,
            columns: 4,
            offsetY: 4,
        },
        [PetDefinition.LIFE_STAGE.adult]: { // adult
            cellNumber: 1,
            cellSize: 32,
            rows: 4,
            columns: 4,
            offsetY: 0,
        },
        [PetDefinition.LIFE_STAGE.elder]: { // elder
            cellNumber: 1,
            cellSize: 32,
            rows: 4,
            columns: 4,
            offsetY: 0,
        }
    }

    static generateCSprite(sprite, noMargin, className){
        const margin = noMargin ? 0 : 10;
        const lifeStage = PetDefinition.getLifeStage(sprite);
        switch(lifeStage){
            case PetDefinition.LIFE_STAGE.baby:
                return `<c-sprite class="${className}" width="16" height="16" index="0" src="${sprite}" pos-x="0" pos-y="0" style="margin-right: ${margin}px;"></c-sprite>`;
            case PetDefinition.LIFE_STAGE.child:
            case PetDefinition.LIFE_STAGE.teen:
                return `<c-sprite class="${className}" width="16" height="16" index="0" src="${sprite}" pos-x="4" pos-y="4" style="margin-right: ${margin}px;"></c-sprite>`;
            default:
                return `<c-sprite class="${className}" width="20" height="20" index="0" src="${sprite}" pos-x="6" pos-y="4" style="margin-right: ${margin}px;"></c-sprite>`;
        }
    }

    static generateFullCSprite(sprite, noMargin, className){
        const lifeStage = PetDefinition.getLifeStage(sprite);

        switch(lifeStage){
            case PetDefinition.LIFE_STAGE.baby:
                return `<c-sprite class="${className}" width="16" height="16" index="0" src="${sprite}" pos-x="0" pos-y="0"></c-sprite>`;
            case PetDefinition.LIFE_STAGE.child:
            case PetDefinition.LIFE_STAGE.teen:
                return `<c-sprite class="${className}" width="24" height="24" index="0" src="${sprite}" pos-x="0" pos-y="0"></c-sprite>`;
            default:
                return `<c-sprite class="${className}" width="32" height="32" index="0" src="${sprite}" pos-x="0" pos-y="0"></c-sprite>`;
        }
    }

    static getLifeStage(sprite){
        return PocketPetOffline.getLifeStage(sprite);
    }
    static getLifeStageLabel(lifeStage){
        let age;
        switch(lifeStage){
            case PetDefinition.LIFE_STAGE.baby: age = 'baby'; break;
            case PetDefinition.LIFE_STAGE.child: age = 'child'; break;
            case PetDefinition.LIFE_STAGE.teen: age = 'teen'; break;
            case PetDefinition.LIFE_STAGE.elder: age = 'elder'; break;
            default: age = 'adult';
        }
        return age;
    }

    static getCharCode(sprite){
        return sprite.replace(/\D+/g, '');
    }

    static getOffspringSprite(petA, petB, spritesArray = PET_BABY_CHARACTERS){
        const seed = (petA.getCharHash() + petB.getCharHash());
        pRandom.save();
        pRandom.seed = seed;
        const sprite = pRandomFromArray(spritesArray) || spritesArray[0];
        pRandom.load();
        return sprite;
    }

    static getSpriteClassName(petDef){
        if(!petDef?.stats?.is_ghost) return '';

        if(petDef.stats.is_ghost === PetDefinition.GHOST_TYPE.angel)
            return 'ghost angel';

        return 'ghost devil';
    }

    static getRandomLifeStage(above = -1){
        let current = -Infinity;
        while(current <= above) {
            current = PetDefinition.LIFE_STAGE[randomFromArray(
                Object.keys(PetDefinition.LIFE_STAGE)
            )];
        }
        return current;
    }

    static LIFE_STAGE = PocketPetOffline.lifeStages;

    static GHOST_TYPE = {
        angel: 1,
        devil: 2,
    }
}
