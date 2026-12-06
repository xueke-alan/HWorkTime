const Missions = {
    current: [],
    currentPts: 0,
    currentStep: 0,
    refreshTime: 0,
    MAX_STEPS: 4,
    DAILY_MISSION_COUNT: 8,
    TYPES: {
        food: 'food',
        pat: 'pat',
        gift: 'gift',
        cook: 'cook',
        win_game: 'win_game',

        buy_food: 'buy_food',
        playdate: 'playdate',
        check_social_post: 'check_social_post',
        find_park_friend: 'find_park_friend',
        use_bath: 'use_bath',
        use_toilet: 'use_toilet',
        clean_room: 'clean_room',
        visit_doctor: 'visit_doctor',
        fulfill_want: 'fulfill_want',
        play_item: 'play_item',

        visit_mall: 'visit_mall',
        visit_market: 'visit_market',
        plant_in_garden: 'plant_in_garden',
        water_crop: 'water_crop',
        play_with_animal: 'play_with_animal',
        feed_animal: 'feed_animal',
        order_food: 'order_food',
        earn_school_points: 'earn_school_points',
        go_to_restaurant: 'go_to_restaurant',
        go_to_rabbithole: 'go_to_rabbithole',
        scratch_lucky_ticket: 'scratch_lucky_ticket',
    },
    TYPE_DESCRIPTIONS: {
        food: 'Eat food',
        pat: 'Pat your pet',
        gift: 'Give gift to a friend',
        cook: 'Cook',
        win_game: 'Win at the game center',

        buy_food: 'Buy food or snacks',
        playdate: 'Invite a friend over',
        check_social_post: 'Check social media posts',
        find_park_friend: 'Find a park friend',
        use_bath: 'Bathe your pet',
        use_toilet: 'Use the toilet',
        clean_room: 'Clean the room',
        visit_doctor: 'Visit the doctor',
        fulfill_want: "Fulfill your pet's want",
        play_item: 'Play with an item',

        visit_mall: 'Visit the mall',
        visit_market: 'Visit the market',
        plant_in_garden: 'Plant something in the garden',
        water_crop: 'Water your garden plant',
        play_with_animal: 'Play with your pet animal',
        feed_animal: 'Feed your pet animal',
        order_food: 'Order something on Snapmeal',
        earn_school_points: 'Earn points at school',
        go_to_restaurant: 'Go to the restaurant',
        go_to_rabbithole: 'Do a Homeworld Getaways activity',
        scratch_lucky_ticket: 'Scratch a lucky ticket',
    },
    MAX_TARGET_COUNTS: {
        scratch_lucky_ticket: 1,
    },
    init: function(data){
        const savedMissions = data?.current;
        if(Array.isArray(savedMissions)) {
            this.current = savedMissions.filter(mission => Object.hasOwn(this.TYPES, mission?.type));
        }
        const removedObsoleteMissions = Array.isArray(savedMissions) && this.current.length < savedMissions.length;
        if(data?.currentPts) this.currentPts = data?.currentPts;
        if(data?.currentStep) this.currentStep = data?.currentStep;
        if(data?.refreshTime) this.refreshTime = data?.refreshTime;
        const refreshed = this.refreshIfNeeded();
        if(removedObsoleteMissions && !this.current.length) {
            this.addMissions(this.DAILY_MISSION_COUNT);
        }
        return Array.isArray(savedMissions) && (removedObsoleteMissions || refreshed);
    },
    getSaveData: function(){
        this.replaceUnavailableMissions();
        return {
            current: this.current,
            currentStep: this.currentStep,
            currentPts: this.currentPts,
            refreshTime: this.refreshTime,
        };
    },
    done: function(type, attribute0) {
        if(!this.current?.length) return;
        this.replaceUnavailableMissions();

        const activeMission = this.current.find(m => m.type === type);
        if(!activeMission) return;

        activeMission.counter += attribute0 ?? 1;

        if(activeMission.counter >= activeMission.targetCount){
            activeMission.counter = activeMission.targetCount;
            activeMission.isDone = true;
        }
    },
    setAllAsDone: function(){
        this.currentStep = this.MAX_STEPS;
    },
    canAssign: function(type){
        const stage = App.petDefinition.lifeStage;
        const { child, teen } = PetDefinition.LIFE_STAGE;
        switch(type) {
            case this.TYPES.cook:
            case this.TYPES.order_food:
            case this.TYPES.go_to_restaurant:
                return stage >= child;
            case this.TYPES.gift:
            case this.TYPES.check_social_post:
            case this.TYPES.go_to_rabbithole:
                return stage >= teen;
            case this.TYPES.earn_school_points:
                return stage >= child && stage <= teen;
            default:
                return true;
        }
    },
    refreshIfNeeded: function(){
        const now = Date.now();
        if(this.refreshTime <= now) {
            this.refresh(now);
            return true;
        }
        return this.replaceUnavailableMissions();
    },
    replaceUnavailableMissions: function(){
        const available = this.current.filter(mission =>
            mission.isDone || mission.isClaimed || this.canAssign(mission.type)
        );
        const removed = this.current.length - available.length;
        if(!removed) return false;

        this.current = available;
        this.addMissions(removed);
        return true;
    },
    refresh: function(now = Date.now()){
        const oneDayInMs = 1000 * 60 * 60 * 24;

        this.current = [];
        this.currentStep = 0;
        if(!this.refreshTime) this.refreshTime = now + oneDayInMs;
        else while(this.refreshTime <= now) { // resets in 24hrs
            this.refreshTime += oneDayInMs;
        }
        this.addMissions(this.DAILY_MISSION_COUNT);
    },
    addMissions: function(count){
        const assigned = new Set(this.current.map(mission => mission.type));
        const available = Object.keys(this.TYPES).filter(type =>
            !assigned.has(type) && this.canAssign(type)
        );

        for(const type of shuffleArray(available).slice(0, count)) {
            const mission = {
                type,
                counter: 0,
                targetCount: Math.min(
                    this.MAX_TARGET_COUNTS[type] || Infinity,
                    random(1, 3),
                ),
                pts: 25,
            }

            mission.description = `${Missions.TYPE_DESCRIPTIONS[mission.type]} ${mission.targetCount} ${mission.targetCount === 1 ? 'time' : 'times'}.`

            this.current.push(mission);
        }
    },
    openRewardsMenu: function(){
        App.sendAnalytics('opened_mission_rewards', Missions.currentPts);

        const foodPool = App.definitions.pools.food();
        const itemsPool = App.definitions.pools.items();
        const accessoriesPool = App.definitions.pools.accessories();
        const exclusivePotionsPool = App.definitions.pools.exclusivePotions();

        const chests = [
            {
                name: 'Standard Chest',
                price: 75,
                info: `
                    <div>
                        <div> gold++++ </div>
                        <div> food+++ </div>
                        <div> items+ </div>
                        <div> accessories+ </div>
                    </div>
                `,
                onClaim: () => {
                    const pool = [
                        ...foodPool,
                        ...foodPool,
                        ...foodPool,
                        ...foodPool,
                        ...itemsPool,
                        ...accessoriesPool,
                    ]
                    App.pullFromPool(pool, { isGoldPull: random(0, 1) });
                }
            },
            {
                name: 'Uncommon Chest',
                price: 125,
                info: `
                    <div>
                        <div> food+ </div>
                        <div> items+ </div>
                        <div> accessories+ </div>
                    </div>
                `,
                onClaim: () => {
                    const pool = [
                        ...foodPool,
                        ...itemsPool,
                        ...accessoriesPool,
                    ]
                    App.pullFromPool(pool);
                }
            },
            {
                name: 'Exclusive Potions',
                price: 100,
                info: `
                    <div>
                        <div> gold++++ </div>
                        <div> ${App.getIcon('flask')}expression skill+ </div>
                        <div> ${App.getIcon('flask')}logic skill+ </div>
                        <div> ${App.getIcon('flask')}endurance skill+ </div>
                        <div> ${App.getIcon('flask')}neglect+ </div>
                        <div> ${App.getIcon('flask')}well behaving+ </div>
                        <div> ${App.getIcon('flask')}misbehaving+ </div>
                        <div> ${App.getIcon('flask')}fulfillment+ </div>
                        <div> ${App.getIcon('flask')}aging up+ </div>
                        <div> ${App.getIcon('flask')}nothingness+ </div>
                    </div>
                `,
                isNew: false,
                onClaim: () => {
                    const pool = [
                        ...exclusivePotionsPool
                    ]
                    App.pullFromPool(pool, { isGoldPull: random(0, 3) });
                }
            },
        ]
        const list = App.displayList([
            {
                _ignore: !App.isDuringChristmas(),
                name: `<small class="flex flex-gap-1 flex-dir-row align-center">
                    <img src="resources/img/misc/xmas_tree_01.png"></img>
                     ${App.translateText('Double rewards during the xmas event!', { protectExactName: false })}
                     ${App.getBadge(App.translateText('active!', { protectExactName: false }), 'neutral')}
                </small>`,
                type: 'text'
            },
            ...chests.map(chest => {
                const title = App.translateText(chest.name, { protectExactName: false });
                return {
                    name:
                        '<div class="pointer-events-none">'
                        + `<div><small>${App.getIcon('coins', true)} <span>${chest.price}</span></small></div>`
                        + title
                        + `<br><small class="inline-list">${chest.info}</small>`
                        + (chest.isNew ? App.getBadge('New!') : '')
                        + '</div>',
                    _disable: chest.price > Missions.currentPts,
                    class: 'large',
                    onclick: () => {
                        App.displayConfirm(`Open the <br> <b>${title}</b> <br> for <br> ${App.getIcon('coins') + chest.price}?`, [
                            {
                                name: `yes`,
                                onclick: () => {
                                    chest.onClaim();
                                    Missions.currentPts -= chest.price;
                                    document.querySelector('#mission-pts').textContent = Missions.currentPts;
                                    list.close();
                                    Missions.openRewardsMenu();
                                    App.sendAnalytics('opened_mission_chest', chest.name);
                                }
                            },
                            {
                                name: 'no',
                                class: 'back-btn',
                                onclick: () => {}
                            }
                        ])
                        return true;
                    }
                }
            }),
            {
                name: `The + symbol represents the drop chance for each entry. The more + symbols, the higher the chance of that item dropping.`,
                type: 'info'
            },
        ], null, 'Rewards');
        return list;
    },
    hasUnclaimedRewards: function(){
        return this.current.filter(m => m.isDone && !m.isClaimed).length;
    },
    openMenu: function(){
        this.refreshIfNeeded();

        if(!this.current?.length) return;

        const SHOW_REWARDS_BADGE = false;

        const list = App.displayList([
            {
                name: `
                    <span>
                        ${App.getIcon('coins', true)}
                        <span id="mission-pts">
                            ${this.currentPts}
                        </span>
                    </span>
                    <button data-rewards class="generic-btn stylized">
                        ${App.getIcon('shopping-bag', true)}
                        ${SHOW_REWARDS_BADGE ? App.getBadge('!') : ''}
                    </button>
                `,
                type: 'text',
                solid: true,
                class: 'flex-between align-center'
            },
            {
                _mount: (me) => me.innerHTML = App.createStepper(this.MAX_STEPS, Missions.currentStep).node.outerHTML,
                name: '',
                type: 'empty',
                style: 'padding: 0 10px; margin: 5px 0 10px 0',
                id: 'missions-stepper',
            },
            ...this.current
            .filter(m => !m.isClaimed)
            .sort((a, b) => !!b.isDone - !!a.isDone)
            .map(m => {
                const title = Missions.TYPE_DESCRIPTIONS[m.type];
                return {
                    _disable: !m.isDone,
                    name: `
                        <div
                            style="max-width: 100%; align-items: center;"
                            class="flex-between width-full pointer-events-none"
                        >
                            <span class="overflow-hidden" style="margin-right: 10px">
                                <div style="width: fit-content" class="${title.length > 10 ? 'marquee' : ''}">
                                    ${App.translateText(title, { protectExactName: false })}
                                </div>
                            </span>

                            <span style="padding: 2px; margin: 0">
                                ${m.counter}/${m.targetCount}
                            </span>
                        </div>
                    `,
                    onclick: (btn) => {
                        btn?.remove();
                        m.isClaimed = true;
                        App.sendAnalytics('mission_done', m.type);
                        setTimeout(() => App.playSound('resources/sounds/ui_click_03.ogg', true))
                        if(Missions.currentStep < Missions.MAX_STEPS){
                            Missions.currentPts += m.pts;
                            Missions.currentStep ++;
                            list.querySelector('#mission-pts').textContent = Missions.currentPts;
                            list.querySelector('#missions-stepper')?._mount?.();
                        }
                        return true;
                    }
                }
            }),
            {
                name: `refreshes in ${moment(Missions.refreshTime).fromNow(true)}`,
                type: 'info'
            },
        ], null, 'Mission board')

        return list;
    }
}
