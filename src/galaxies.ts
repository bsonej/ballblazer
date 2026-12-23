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

export function randomGalaxyCupFinal(): string {
  const name = GALAXIES[Math.floor(Math.random() * GALAXIES.length)]!.trim();
  const titled = name.endsWith("Galaxy") || name.endsWith("Cloud") || name.endsWith("Object")
    ? name
    : `${name} Galaxy`;
  return `${titled} Cup Final`;
}
