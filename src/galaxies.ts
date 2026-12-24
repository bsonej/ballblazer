const GALAXIES = [
  "Andromeda",
  "Triangulum",
  "Whirlpool",
  "Sombrero",
  "Pinwheel",
  "Cartwheel",
  "Tadpole",
  "Sunflower",
  "Bode's",
  "Circinus",
  "Sculptor",
  "Comet",
  "Cigar",
  "Black Eye",
  "Southern Pinwheel",
  "Fireworks",
  "Needle",
  "Hoag's Object",
  "Antennae",
  "Mice",
  "Backward",
  "Mayall's Object",
  "Condor",
  "Medusa",
  "Porpoise",
  "Silver Coin",
  "Centaurus A",
  "Large Magellanic Cloud",
  "Small Magellanic Cloud",
  "Milky Way",
] as const;

export function galaxyCupFinal(name: string): string {
  const trimmed = name.trim();
  const titled = /\bgalaxy\b/i.test(trimmed) ? trimmed : `${trimmed} Galaxy`;
  return `${titled} Cup Final`;
}

export function randomGalaxyCupFinal(): string {
  const name = GALAXIES[Math.floor(Math.random() * GALAXIES.length)]!;
  return galaxyCupFinal(name);
}
