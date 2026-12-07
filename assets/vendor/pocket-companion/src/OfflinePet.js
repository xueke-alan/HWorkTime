/* Shared, render-free pet rules for the workspace and the game. */
"use strict";

function getGeneratedNameParts(pet) {
  const { name, nameOrigin, nameParts } = pet;
  if (nameOrigin !== "companion" && nameOrigin !== "animal") return;
  const { root, suffix } = nameParts ?? {};
  if (typeof root === "string" && root && typeof suffix === "string" && name === root + suffix)
    return { root, suffix };
}

globalThis.PocketPetOffline = (() => {
  const HOUR = 3600000;
  const STEP = 500;
  const MAX_TIME = 7 * 24 * HOUR;
  const BATCH = 16384;
  const MAX_FATE_CHANGES = 8;
  const genderVersion = 2;
  const birthGenders = ["mars", "venus"];
  const petGenders = ["genderless", ...birthGenders, "transgender", "venus-mars"];
  const lifeStages = { baby: 0, child: 0.5, teen: 1, adult: 2, elder: 3 };
  const ageHours = [24, 36, 48, 336];
  const characters = [
    PET_BABY_CHARACTERS,
    PET_CHILD_CHARACTERS,
    PET_TEEN_CHARACTERS,
    PET_ADULT_CHARACTERS,
    PET_ELDER_CHARACTERS,
  ];
  const stages = Object.values(lifeStages);
  const evolutionPools = characters.map((group) => [...group]);
  const stageNames = Object.keys(lifeStages);
  const sleepHours = { start: 21, end: 8 };
  const daycareHours = { start: 16, end: 18, pickup: 8 };
  const skills = {
    bounds: 30,
    ratings: { endurance: 1, logic: 2, expression: 3 },
  };
  const restoreSettings = {
    automaticAging: true,
    sleepingHoursOffset: 0,
    isTester: false,
    skillsAffectingEvolution: true,
    evolutionMode: "random",
  };
  const moodDesire = 35;
  const moodSatisfaction = 70;

  // Trait definitions shared by the pet's growth rules and its information UI.
  const traits = {
      charismatic: {
          name: 'Charismatic',
          description: 'Will build up friendships way faster and is more likely to want to visit friends.',
          opposite: ['introvert'],
          icon: 0,
      },
      introvert: {
          name: 'Introvert',
          description: 'Has harder time building up friendships and is unlikely they want to visit friends.',
          opposite: ['charismatic'],
          icon: 1,
      },
      lucky: {
          name: 'Lucky',
          description: 'Has a chance to get more rewards from winning mini-games.',
          icon: 2,
      },
      hardWorker: {
          name: 'Hard Worker',
          description: 'Earns more money from work.',
          icon: 3,
      },
      athletic: {
          name: 'Athletic',
          description: 'Excels in Endurance classes.',
          icon: 4,
      },
      artistic: {
          name: 'Artistic',
          description: 'Excels in Expression classes.',
          icon: 5,
      },
      logical: {
          name: 'Logical',
          description: 'Excels in Logic classes.',
          icon: 6,
      },
      /* computerWhiz: {
          name: 'Computer Whiz',
          description: 'Has a chance of making money when using the computer.',
      }, */
      treasurer: {
          name: 'Treasurer',
          description: 'Constantly wants to play with their items and gets higher happiness boost from playing with them.',
          icon: 7,
      },
      shopaholic: {
          name: 'Shopaholic',
          description: 'Gets a huge happiness boost from buying stuff.',
          icon: 8,
      },
      moneySaver: {
          name: 'Money Saver',
          description: 'Has chance of saving some money when spending it.',
          icon: 9,
      },
      romantic: {
          name: 'Romantic',
          description: 'Has a very high chance of succeeding on dates and can go on dates with anyone even if their friendship is not high.',
          icon: 10,
      },
      slowLearner: {
          name: 'Slow Learner',
          description: 'Has harder time learning in class.',
          icon: 11,
      },
      botanist: {
          name: 'Botanist',
          description: 'Their plants take a way longer time to die.',
          icon: 12,
      },
      plentyHarvest: {
          name: 'Plenty Harvest',
          description: 'Have a chance to get more drops when harvesting plants.',
          icon: 27,
      },
      grumpy: {
          name: 'Grumpy',
          description: 'Is more reactive to having their needs not met.',
          icon: 13,
      },
      proper: {
          name: 'Proper',
          description: 'Never misbehaves.',
          icon: 14,
      },
      naturalChef: {
          name: 'Natural Chef',
          description: 'Has a chance of creating more food when cooking.',
          icon: 15,
      },
      germGuardian: {
          name: 'Germ Guardian',
          description: 'Gets sick way less often.',
          icon: 16,
      },
      playBurnout: {
          name: 'Play Burnout',
          description: 'Fun need drops way faster.',
          opposite: ['chill'],
          icon: 17,
      },
      chill: {
          name: 'Chill',
          description: 'Fun need drops slower.',
          opposite: ['playBurnout'],
          icon: 18,
      },
      voraciousHunger: {
          name: 'Voracious Hunger',
          description: 'Hunger need drops way faster.',
          opposite: ['lightEater'],
          icon: 19,
      },
      lightEater: {
          name: 'Light Eater',
          description: 'Hunger need drops slower.',
          opposite: ['voraciousHunger'],
          icon: 20,
      },
      restless: {
          name: 'Restless',
          description: 'Sleep need drops way faster.',
          opposite: ['deepSleeper'],
          icon: 21,
      },
      deepSleeper: {
          name: 'Deep Sleeper',
          description: 'Sleep need drops slower.',
          opposite: ['restless'],
          icon: 22,
      },
      tinyTank: {
          name: 'Tiny Tank',
          description: 'Bladder need drops way faster.',
          opposite: ['ironBladder'],
          icon: 23,
      },
      ironBladder: {
          name: 'Iron Bladder',
          description: 'Bladder need drops slower.',
          opposite: ['tinyTank'],
          icon: 24,
      },
      dustMagnet: {
          name: 'Dust Magnet',
          description: 'Cleanliness need drops way faster.',
          opposite: ['selfCleaning'],
          icon: 25,
      },
      selfCleaning: {
          name: 'Self-Cleaning',
          description: 'Cleanliness need drops slower.',
          opposite: ['dustMagnet'],
          icon: 26,
      },
      ambitious: {
          name: 'Ambitious',
          description: 'Earns more from skill jobs and loses less fun from them.',
          icon: 28,
      },
      haggler: {
          name: 'Haggler',
          description: 'Sells food for more money.',
          icon: 29,
      },
      gamer: {
          name: 'Gamer',
          description: 'Wants to play mini-games more often and gets more fun from them.',
          icon: 30,
      },
      independent: {
          name: 'Independent',
          description: `Needs drop slower while you are away.`,
          opposite: ['clingy'],
          icon: 31,
      },
      clingy: {
          name: 'Clingy',
          description: `Needs drop faster while you are away.`,
          opposite: ['independent'],
          icon: 32,
      },
      depressed: {
          name: 'Depressed',
          description: 'Perpetually sad.',
          icon: 33,
          noRandomDevelopment: true,
      }
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const randomInt = (min, max) =>
    Math.floor(Math.random() * (max - min + 1)) + min;

  function createStats(now, pick = randomInt) {
    return {
        speed: 0.01,
        // hunger
        max_hunger: 100,
        hunger_satisfaction: 85, // note: when reaching this they won't want anymore food
        hunger_min_desire: 40, // note: when below this number they desire it
        hunger_depletion_rate: 0.0145,
        activity_hunger_depletion: 0.5,
        // sleep
        max_sleep: 100,
        sleep_satisfaction: 70,
        sleep_min_desire: 20,
        sleep_depletion_rate: 0.0034,
        sleep_replenish_rate: 0.1,
        light_sleepiness: 0.01,
        activity_sleep_depletion: 0.3,
        // fun
        max_fun: 100,
        fun_min_desire: moodDesire,
        fun_satisfaction: moodSatisfaction,
        fun_depletion_rate: 0.0235,
        // bladder
        max_bladder: 100,
        bladder_depletion_rate: 0.015,
        // health
        max_health: 100,
        health_depletion_mult: 0.5, // from 0 to 1, 0 means immune to all health risks
        health_depletion_rate: 0.0055,
        // cleanliness
        max_cleanliness: 100,
        cleanliness_depletion_mult: 20,
        cleanliness_depletion_rate: 0.0115,
        // death ticker
        max_death_tick: 100, // ~ 54 hours
        baby_max_death_tick: 44, // ~ 24 hours
        child_max_death_tick: 60, // ~ ?? hours
        teen_max_death_tick: 74, // ~ 40 hours
        death_tick_rate: 0.000289,
        // care
        max_care: 3,
        // wander (sec)
        wander_min: 0.5,
        wander_max: 4,

        // discipline
        max_discipline: 100,
        discipline_depletion_rate: 0.00009, // 154 hours
        is_misbehaving: false,
        last_time_praise_given: 0,
        last_time_misbehave_attempted: now,

        // current
        current_hunger: 40,
        current_sleep: 70,
        current_fun: 10,
        current_bladder: 10,
        current_health: 90,
        current_cleanliness: 50,
        current_death_tick: 100,
        current_care: 1,
        current_discipline: pick(5, 20),

        // gold
        gold: 15,

        // other stats
        is_sleeping: false,
        has_poop_out: false,
        is_egg: false,
        is_player_family: false,
        is_at_parents: false,
        parent_care_until: null,
        is_dead: false,
        is_at_vacation: false,
        current_want: {
            type: null,
            item: null,
            appearTime: null,
            pendingFulfilled: null,
            next_refresh_ms: now + pick(5000, 30000),
        },
        should_care_increase: true,
        used_toilet: 0,
        is_potty_trained: false,
        current_rabbit_hole: {
            name: false,
            endTime: false,
        },
        is_revived_once: false,
        is_ghost: false,
        last_eaten: [],
        has_toothache: false,
        favorites: {},

        // skill points
        current_expression: 0,
        current_logic: 0,
        current_endurance: 0,

        // school class visits
        schoolClassesToday: 0,
        lastSchoolClassLimitReset: now,
        has_received_school_invite: false,

        // gender
        gender: birthGenders[pick(0, birthGenders.length - 1)],
    };
  }

  function getLifeStage(sprite) {
    const index = characters.findIndex((collection) => collection.includes(sprite));
    return stages[index] ?? lifeStages.adult;
  }

  function nextBirthday(stage, birthday) {
    const index = stages.indexOf(stage);
    if (index < 0 || index >= ageHours.length) return false;
    return new Date(birthday).getTime() +
      ageHours.slice(0, index + 1).reduce((total, hours) => total + hours, 0) * HOUR;
  }

  function evolutionBranch(pet, settings, {
    stage = getLifeStage(pet.sprite),
    rating = pet.stats.current_care,
  } = {}) {
    if (stage === lifeStages.adult || stage === lifeStages.elder) return null;
    if (rating > 1 && settings.skillsAffectingEvolution) {
      let topSkill;
      let highest = skills.bounds;
      // This order resolves ties in favor of the first skill.
      for (const skill of ["endurance", "logic", "expression"]) {
        if (pet.stats["current_" + skill] > highest) {
          highest = pet.stats["current_" + skill];
          topSkill = skill;
        }
      }
      rating = skills.ratings[topSkill] || rating;
    }
    return rating === 1 || rating === 3 ? rating : 2;
  }

  function newPetId() {
    return Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
  }

  function evolutionPreference(settings) {
    return settings.evolutionMode === "classic" ? "classic" : "random";
  }

  function initializeEvolution(pet, settings) {
    pet.petId = newPetId();
    pet.evolutionMode = evolutionPreference(settings);
    return pet;
  }

  function sampleEvolution(stage, count, key) {
    const pool = [...evolutionPools[stage]];
    const pick = seededRandom(key);
    return Array.from({ length: count }, () => pool.splice(pick(0, pool.length - 1), 1)[0]);
  }

  function evolutionFate(pet) {
    if (pet.evolutionMode !== "random" || pet.stats.is_egg) return null;
    const stage = getLifeStage(pet.sprite);
    if (stage === lifeStages.elder) return null;
    const current = pet.evolutionFate;
    const pool = evolutionPools[stages.indexOf(stage) + 1];
    const count = stage === lifeStages.adult ? 1 : 3;
    if (current?.stage === stage &&
        Array.isArray(current.candidates) && current.candidates.length === count &&
        new Set(current.candidates).size === count && current.candidates.every((sprite) => pool.includes(sprite))) {
      if (Number.isInteger(current.changes) && current.changes >= 0 && current.changes <= MAX_FATE_CHANGES) return current;
      if (typeof current.changed === "boolean") {
        return { stage, changes: Number(current.changed), candidates: current.candidates };
      }
    }
    return drawEvolutionFate(pet, stage, 0);
  }

  function evolutionFateChangePrice(fate) {
    return fate && fate.changes < MAX_FATE_CHANGES ? 200 * 2 ** fate.changes : null;
  }

  function drawEvolutionFate(pet, stage, changes) {
    // Keep the original draws for unchanged and once-changed saves.
    const draw = changes <= 1 ? Boolean(changes) : changes;
    return {
      stage,
      changes,
      candidates: sampleEvolution(
        stages.indexOf(stage) + 1, stage === lifeStages.adult ? 1 : 3,
        JSON.stringify(["evolution-v1", pet.petId, stage, draw]),
      ),
    };
  }

  function syncEvolutionFate(pet) {
    pet.evolutionFate = evolutionFate(pet) ?? undefined;
  }

  function offspringShape(parent, partner) {
    if (parent.evolutionMode !== "random") return null;
    const pair = [parent.petId, partner.petId].sort();
    return sampleEvolution(0, 1, JSON.stringify(["offspring-v1", pair]))[0];
  }

  function evolveChoices(pet, settings, pick, {
    npc = false, playerStage, all = false, stage = getLifeStage(pet.sprite),
    fallbackSprite,
  } = {}) {
    if (pet.stats?.is_dead) return false;
    const fate = !npc && evolutionFate(pet);
    if (fate) {
      if (all || fate.candidates.length === 1) return fate.candidates;
      return [fate.candidates[evolutionBranch(pet, settings, { stage }) - 1]];
    }
    const group = characters[stages.indexOf(stage)];
    const choices = GROWTH_CHART[pet.sprite] || GROWTH_CHART[
      fallbackSprite ? fallbackSprite() : group[pick(0, group.length - 1)]
    ];
    const evolutions = choices || (() => {
      const sprites = Object.keys(GROWTH_CHART);
      return GROWTH_CHART[sprites[pick(0, sprites.length - 1)]];
    })();
    if (all) return evolutions;
    if (stage === lifeStages.adult)
      return npc && playerStage !== lifeStages.elder ? false : [evolutions[0]];
    if (stage === lifeStages.elder) return false;

    const rating = npc ? pick(1, 3) : pet.stats.current_care;
    return [evolutions[evolutionBranch(pet, settings, { stage, rating }) - 1]];
  }

  function chooseTrait(current, pick, ignoreLimit, definitions = traits) {
    if (!ignoreLimit && current.length >= 5) return;
    const names = Object.keys(definitions);
    const excluded = new Set(current.flatMap((name) => definitions[name]?.opposite ?? []));
    for (let i = 0; i < 9999; i++) {
      const name = names[pick(0, names.length - 1)];
      if (!definitions[name]?.noRandomDevelopment && !current.includes(name) && !excluded.has(name))
        return name;
    }
  }

  function seededRandom(key) {
    let state = 2166136261;
    for (let i = 0; i < key.length; i++)
      state = Math.imul(state ^ key.charCodeAt(i), 16777619);
    return (min, max) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return min + Math.floor((state / 0x100000000) * (max - min + 1));
    };
  }

  function genderForIdentity(key) {
    return birthGenders[seededRandom(JSON.stringify(["pet-gender", key]))(0, 1)];
  }

  function migrateGenderSettings(settings) {
    if (settings?.genderVersion >= genderVersion) return settings;
    const genderedPets = settings?.genderVersion >= 1 ? settings.genderedPets ?? true : true;
    return { ...settings, genderVersion, genderedPets };
  }

  function migratePetGenders(pet, identity, alreadyAssigned) {
    const records = [];
    const matches = new Map();
    const entries = (value) => Array.isArray(value) ? value.entries() : [];
    const collect = (record, path) => {
      if (!record || typeof record !== "object" || Array.isArray(record)) return;
      const key = record.petId || JSON.stringify([identity, path]);
      const hasOriginalId = !!record.petId && !String(record.petId).startsWith('["legacy-friend",');
      const live = !path.length || (path[0] === "friends" && path.length === 2);
      const entry = { record, key, hasOriginalId, live };
      records.push(entry);
      const birthday = record.birthday;
      const birth = typeof birthday === "number" || typeof birthday === "string"
        ? new Date(birthday).getTime() : NaN;
      if (record.name && record.sprite && Number.isFinite(birth) && birth > 0) {
        const fingerprint = JSON.stringify([record.name, record.sprite, birth]);
        if (!matches.has(fingerprint)) matches.set(fingerprint, []);
        matches.get(fingerprint).push(entry);
      }
      for (const [index, friend] of entries(record.friends))
        collect(friend, [...path, "friends", index]);
      for (const [index, generation] of entries(record.family))
        for (const [member, relative] of entries(generation))
          collect(relative, [...path, "family", index, member]);
      for (const [index, predecessor] of entries(record.deceasedPredecessors))
        collect(predecessor, [...path, "deceasedPredecessors", index]);
    };
    collect(pet, []);
    for (const group of matches.values()) {
      if (group.length < 2) continue;
      const originalIds = new Set(group.filter((entry) => entry.hasOriginalId).map((entry) => entry.key));
      const liveIds = new Set(group.filter((entry) => entry.live).map((entry) => entry.key));
      if (originalIds.size > 1 || liveIds.size > 1) continue;
      const key = originalIds.values().next().value ?? liveIds.values().next().value ?? group[0].key;
      for (const entry of group) entry.key = key;
    }

    const groups = new Map();
    for (const entry of records) {
      if (!groups.has(entry.key)) groups.set(entry.key, []);
      groups.get(entry.key).push(entry);
    }
    for (const [key, group] of groups) {
      if (alreadyAssigned && group.length === 1) continue;
      const hasGender = ({ record }) => petGenders.includes(record.stats?.gender) &&
        (alreadyAssigned || record.stats.gender !== "genderless");
      const source = group.find((entry) => entry.live && hasGender(entry)) ?? group.find(hasGender);
      const gender = source?.record.stats.gender ?? genderForIdentity(key);
      for (const { record } of group) record.stats = { ...record.stats, gender };
    }
  }

  function restrictsPairing(pet, settings) {
    return settings.genderedPets === true && pet.restrictPartnerGender === true;
  }

  function oppositeGender(gender) {
    if (gender === "mars") return "venus";
    if (gender === "venus") return "mars";
  }

  function canPair(pet, partner, settings) {
    if (!restrictsPairing(pet, settings)) return true;
    const opposite = oppositeGender(pet.stats.gender);
    return !!opposite && partner.stats.gender === opposite;
  }

  function grow(pet, asOf, settings, pick, { npc = false, playerStage } = {}) {
    const choices = evolveChoices(pet, settings, pick, { npc, playerStage });
    if (!choices) return false;
    const next = choices[pick(0, choices.length - 1)];
    if (!next || getLifeStage(next) <= getLifeStage(pet.sprite)) return false;
    pet.sprite = next;
    pet.spriteSkin = false;
    pet.lastBirthday = asOf;
    const stage = getLifeStage(next);
    if (!npc) syncEvolutionFate(pet);
    for (const friend of pet.friends || [])
      grow(friend, asOf, settings, pick, { npc: true, playerStage: npc ? playerStage : stage });
    if (!npc) {
      pet.traits ||= [];
      const trait = chooseTrait(pet.traits, pick);
      if (trait) pet.traits.push(trait);
    }
    if (stage === lifeStages.elder) {
      pet.stats ||= {};
      pet.stats.has_toothache = false;
    }
    return true;
  }

  function isSleepHour(hour, offset) {
    const normalize = (value) => ((value % 24) + 24) % 24;
    const start = normalize(sleepHours.start + offset);
    const end = normalize(sleepHours.end + offset);
    hour = normalize(hour);
    return start <= end ? hour >= start && hour < end : hour >= start || hour < end;
  }

  function daycarePickupAt(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, daycareHours.pickup).getTime();
  }

  function restoreDaycareDeadline(stats, savedAt) {
    if (!stats.is_at_parents) return null;
    const until = stats.parent_care_until;
    if (Number.isSafeInteger(until) && until > 0) return until;
    // An old save only recorded whether the pet was at the parents' house.
    return Number.isSafeInteger(savedAt) && savedAt > 0
      ? new Date(savedAt).setHours(daycareHours.end, 0, 0, 0)
      : null;
  }

  function endDaycareIfDue(stats, now, leftDaycare) {
    if (!stats.is_at_parents || (stats.parent_care_until != null && now < stats.parent_care_until)) return;
    leftDaycare?.();
    stats.is_at_parents = false;
    stats.parent_care_until = null;
  }

  const needs = ["current_health", "current_fun", "current_hunger", "current_cleanliness"];
  function adjustCare(stats, change) {
    stats.current_care = clamp(stats.current_care + change, 1, stats.max_care);
  }

  function deathLimit(stats, stage) {
    if (stage === lifeStages.baby) return stats.baby_max_death_tick;
    if (stage === lifeStages.child) return stats.child_max_death_tick;
    if (stage === lifeStages.teen) return stats.teen_max_death_tick;
    return stats.max_death_tick;
  }

  // Update only model data. Online play can attach activity callbacks for the current step.
  function step(stats, hasTrait, stage, hour, {
    now, offline, offset, atHome, useToilet, leftDaycare, afterNeeds,
  }) {
    if (stats.is_dead) return null;
    const offlineNight = offline && isSleepHour(hour, offset);
    let multiplier = offline ? (offlineNight ? 0.05 : 0.25) : 1;
    if (offline && hasTrait("independent")) multiplier *= 0.8;
    if (offline && hasTrait("clingy")) multiplier *= 1.2;
    if (stage === lifeStages.baby) multiplier *= 1.65;
    if (stage === lifeStages.child) multiplier *= 1.46;
    if (stage === lifeStages.teen) multiplier *= 1.3;
    endDaycareIfDue(stats, now, leftDaycare);
    if (stats.is_at_parents || stats.is_at_vacation)
      multiplier = -0.1;

    let hunger = stats.hunger_depletion_rate * multiplier;
    if (hasTrait("lightEater")) hunger *= 0.5;
    if (hasTrait("voraciousHunger")) hunger *= 1.5;
    let sleep = stats.sleep_depletion_rate * multiplier;
    if (hasTrait("deepSleeper")) sleep *= 0.5;
    if (hasTrait("restless")) sleep *= 1.5;
    if (offline) sleep /= 2;
    if (stats.is_sleeping || offlineNight)
      sleep = -stats.sleep_replenish_rate * (offlineNight ? 2 : 1);
    let fun = stats.fun_depletion_rate * multiplier;
    if (hasTrait("chill")) fun *= 0.5;
    if (hasTrait("playBurnout")) fun *= 1.5;
    let bladder = stats.bladder_depletion_rate * multiplier;
    if (hasTrait("ironBladder")) bladder *= 0.5;
    if (hasTrait("tinyTank")) bladder *= 1.5;
    let health = stats.health_depletion_rate * multiplier;
    if (hasTrait("germGuardian")) health *= 0.5;
    let cleanliness = stats.cleanliness_depletion_rate * multiplier;
    if (hasTrait("selfCleaning")) cleanliness *= 0.5;
    if (hasTrait("dustMagnet")) cleanliness *= 1.5;
    const discipline = stats.is_at_vacation ? 0 : stats.discipline_depletion_rate;
    const maxDeathTick = deathLimit(stats, stage);

    stats.current_hunger = Math.max(0, clamp(stats.current_hunger, 0, stats.max_hunger) - hunger);
    stats.current_sleep = Math.max(0, clamp(stats.current_sleep, 0, stats.max_sleep) - sleep);
    if (stats.current_sleep === 0 && atHome()) stats.is_sleeping = true;
    stats.current_fun = Math.max(0, clamp(stats.current_fun, 0, stats.max_fun) - fun);
    if (hasTrait("depressed")) stats.current_fun = 0;
    stats.current_bladder = clamp(stats.current_bladder, 0, stats.max_bladder) - bladder;
    if (stats.current_bladder <= 0) {
      stats.current_bladder = stats.max_bladder;
      if (stats.is_potty_trained) useToilet?.();
      else stats.has_poop_out = (stats.has_poop_out || 0) + 1;
    }
    stats.current_cleanliness = Math.max(0,
      clamp(stats.current_cleanliness, 0, stats.max_cleanliness) - cleanliness);
    const dirty = stats.current_cleanliness <= 25;
    stats.current_health = clamp(stats.current_health, 0, stats.max_health);
    if (stats.has_poop_out || dirty) {
      stats.current_health -= health * stats.health_depletion_mult;
      stats.current_cleanliness -= cleanliness * stats.cleanliness_depletion_mult;
    }
    stats.current_health = Math.max(0, stats.current_health);
    stats.current_discipline = Math.max(0,
      clamp(stats.current_discipline, 0, stats.max_discipline) - discipline);
    if (stats.current_discipline === 0 && !hasTrait("proper")) stats.is_misbehaving = true;

    const allEmpty = needs.every((name) => stats[name] <= 0);
    if (allEmpty && !stats.is_ghost) stats.current_death_tick -= stats.death_tick_rate;
    else stats.current_death_tick = maxDeathTick;
    if (stats.current_death_tick <= 0) stats.is_dead = true;
    afterNeeds?.(needs);
    if (allEmpty) {
      stats.current_care = 1;
      adjustCare(stats, -1);
    }
    if (needs.every((name) => stats[name] > (stats.hunger_satisfaction || 85))) {
      if (stats.should_care_increase) {
        stats.should_care_increase = false;
        adjustCare(stats, 1);
      }
    } else if (needs.some((name) => stats[name] < 65)) {
      stats.should_care_increase = true;
    }
    return { dirty, maxDeathTick };
  }

  function percentage(value, max) {
    return Math.round(clamp((value / max) * 100, 0, 100));
  }

  function moodLevel(stats, hasTrait) {
    const desire = stats.fun_min_desire ?? moodDesire;
    const satisfaction = stats.fun_satisfaction ?? moodSatisfaction;
    if (stats.current_fun < desire * (hasTrait("grumpy") ? 1.8 : 1))
      return "bored";
    return stats.current_fun > satisfaction ? "amused" : "neutral";
  }

  function status(pet, asOf = Date.now()) {
    const stats = pet?.stats;
    if (!stats || stats.is_dead) return null;
    const name = typeof pet.name === "string" ? pet.name.trim() : "";
    const nameParts = getGeneratedNameParts(pet);
    const nameFields = {
      name,
      ...(pet.nameOrigin ? { nameOrigin: pet.nameOrigin } : {}),
      ...(nameParts ? { nameParts } : {}),
    };
    if (stats.is_egg) {
      const egg = stats.is_ghost === 1 ? "angel" : stats.is_ghost === 2 ? "devil" : "normal";
      return {
        egg: true,
        ...nameFields,
        sprite: `resources/img/misc/egg_${egg}_01.png`,
        frameSize: 16,
      };
    }
    if (!Number.isFinite(stats.current_hunger) || !Number.isFinite(stats.current_fun)) return null;
    const hunger = percentage(stats.current_hunger, stats.max_hunger ?? 100);
    const mood = percentage(stats.current_fun, stats.max_fun ?? 100);
    if (!Number.isFinite(hunger) || !Number.isFinite(mood)) return null;
    const stage = getLifeStage(pet.sprite);
    const { birthday } = pet;
    const bornAt = birthday instanceof Date
      ? birthday.getTime()
      : typeof birthday === "string" ? Date.parse(birthday) : birthday;
    const ageHours = Number.isFinite(bornAt) && bornAt > 0 && bornAt <= asOf
      ? Math.floor((asOf - bornAt) / HOUR)
      : null;
    const frameSize = stage === lifeStages.baby ? 16 : stage < lifeStages.adult ? 24 : 32;
    const sprite = pet.spriteSkin && characters.some((collection) => collection.includes(pet.spriteSkin))
      ? pet.spriteSkin
      : pet.sprite || "";
    return {
      ...nameFields,
      sprite,
      frameSize,
      stage: stageNames[stages.indexOf(stage)],
      ageHours,
      sleeping: stats.is_sleeping === true,
      hunger,
      mood,
      moodLevel: moodLevel(stats, (trait) => pet.traits?.includes?.(trait)),
    };
  }

  async function restore(save, asOf, { offline = true, yieldTask } = {}) {
    const savedAt = save?.last_time;
    const elapsedMs = Number.isSafeInteger(savedAt) && savedAt > 0 ? Math.max(0, asOf - savedAt) : 0;
    if (!save?.pet?.stats || typeof save.pet.sprite !== "string")
      return { pet: null, asOf, elapsedMs };

    const pet = JSON.parse(JSON.stringify(save.pet));
    const settings = { ...restoreSettings, ...save.settings };
    const identity = JSON.stringify([save.user_id, pet.birthday ?? pet.name]);
    pet.evolutionMode = pet.evolutionMode === "random" ? "random" : "classic";
    pet.petId ||= `legacy:${identity}`;
    for (const [index, friend] of (pet.friends || []).entries()) {
      friend.petId ||= JSON.stringify(["legacy-friend", pet.petId, index]);
    }
    if (!(save.settings?.genderVersion >= genderVersion)) {
      migratePetGenders(pet, identity, save.settings?.genderVersion >= 1);
    }
    const stats = pet.stats = Object.assign(createStats(savedAt || asOf, seededRandom(identity)), {
      is_egg: true,
    }, pet.stats);
    stats.parent_care_until = restoreDaycareDeadline(stats, savedAt);
    syncEvolutionFate(pet);
    let stage = getLifeStage(pet.sprite);
    let birthday = settings.automaticAging && !stats.is_egg && nextBirthday(stage, pet.birthday);
    const evolvedSprites = [];
    const advanceGrowth = (time) => {
      while (birthday && birthday < time && !stats.is_dead) {
        if (!grow(pet, birthday + 1, settings, seededRandom(`${identity}/${stage}/${birthday}`))) {
          birthday = false;
          break;
        }
        evolvedSprites.push(pet.sprite);
        stage = getLifeStage(pet.sprite);
        birthday = nextBirthday(stage, pet.birthday);
      }
    };
    if (stats.current_rabbit_hole?.name) stats.is_sleeping = false;

    const steps = Math.floor(Math.min(elapsedMs, MAX_TIME) / STEP);
    if (offline && !stats.is_egg && !stats.is_dead) {
      const hasTrait = (name) => pet.traits?.includes(name);
      const localTime = new Date(savedAt);
      const context = { offline: true, offset: settings.sleepingHoursOffset, atHome: () => true };
      advanceGrowth(Math.min(savedAt, asOf));
      for (let i = 1; i <= steps && !stats.is_dead; i++) {
        const time = savedAt + i * STEP;
        if (birthday && birthday < time) advanceGrowth(time);
        localTime.setTime(time);
        context.now = time;
        step(stats, hasTrait, stage, localTime.getHours(), context);
        if (yieldTask && i % BATCH === 0 && i < steps && !stats.is_dead)
          await yieldTask();
      }
    }
    endDaycareIfDue(stats, asOf);
    advanceGrowth(asOf);
    if (!stats.is_sleeping && !settings.isTester)
      stats.is_sleeping = isSleepHour(new Date(asOf).getHours(), settings.sleepingHoursOffset) && !stats.is_egg;
    if (stats.current_rabbit_hole?.name) stats.is_sleeping = false;
    return { pet, asOf, elapsedMs, evolvedSprites };
  }

  return {
    restore, status, moodLevel, createStats, getLifeStage, nextBirthday, evolveChoices, evolutionBranch,
    newPetId, evolutionPreference, initializeEvolution, evolutionFate, drawEvolutionFate, evolutionFateChangePrice,
    syncEvolutionFate, offspringShape, genderForIdentity, migrateGenderSettings,
    restrictsPairing, oppositeGender, canPair,
    chooseTrait, lifeStages, adjustCare, deathLimit, step, traits, isSleepHour, sleepHours,
    daycareHours, daycarePickupAt, restoreDaycareDeadline, endDaycareIfDue, skills, ageHours, restoreSettings,
    maxOfflineSeconds: MAX_TIME / 1000,
  };
})();
