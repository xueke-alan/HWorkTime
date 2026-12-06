import type { PetKind } from "./pet-catalog";

const goldAppearances = {
  bat: "creative-neon-echo",
  bear: "creative-lava-rock-bear",
  bunny: "creative-moon-frost-bunny",
  cat: "creative-snowy-night-cat",
  chicken: "creative-blue-porcelain-chicken",
  crane: "creative-porcelain-crane",
  crow: "creative-iridescent-raven",
  deer: "creative-star-dapple-deer",
  dog: "creative-aurora-shepherd",
  dragonfly: "creative-aurora-wings",
  falcon: "creative-electric-blue-falcon",
  fox: "creative-ghostfire-fox",
  frog: "creative-obsidian-gold-frog",
  goat: "creative-glass-horn-goat",
  "baby-axolotl": "creative-deep-sea-stars",
  puppy: "creative-soda-pop-puppy",
  "baby-fox": "creative-cherry-flame-fox",
  "baby-hedgehog": "creative-little-mossball",
  "baby-otter": "creative-cocoa-coral",
  piglet: "creative-midnight-spots",
  lion: "creative-sun-halo-lion",
  mouse: "creative-copper-coin-mouse",
  owl: "creative-starry-owl",
  panda: "creative-blue-porcelain-panda",
  parrot: "creative-jade-and-gold-parrot",
  pig: "creative-lime-spots",
  raccoon: "creative-electric-raccoon",
  sheep: "creative-ember-fleece",
  squirrel: "creative-silver-mist-squirrel",
  tiger: "creative-neon-stripe-tiger",
  turtle: "creative-star-chart-turtle",
  wolf: "creative-aurora-wolf",
} satisfies Record<PetKind, `creative-${string}`>;

export function appearanceGrade(
  type: PetKind,
  color: string,
): "standard" | "creative" | "gold" {
  if (color === goldAppearances[type]) return "gold";
  return color.startsWith("creative-") ? "creative" : "standard";
}
