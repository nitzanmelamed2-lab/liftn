// מכין את ציורי המאכלים: node tools/ui/drawings.mjs <תיקייה של https://github.com/microsoft/fluentui-emoji>
// שומר רק את מה שב-app/nutrition/drawings.js, מוקטן ל-128 פיקסלים.
import { copyFile, mkdir, readdir } from "node:fs/promises";
import sharp from "sharp";
import { DRAWINGS } from "../../app/nutrition/drawings.js";

const FROM = {
  plate: "Fork and knife with plate", omelette: "Cooking", cheese: "Cheese wedge", milk: "Glass of milk", bowl: "Bowl with spoon", coffee: "Hot beverage", tea: "Teacup without handle", drink: "Cup with straw", "apple-juice": "Beverage box", water: "Droplet",
  rice: "Cooked rice", pasta: "Spaghetti", salad: "Green salad", meat: "Cut of meat", chicken: "Poultry leg", fries: "French fries", "sweet-potato": "Roasted sweet potato", leaves: "Leafy green", corn: "Ear of corn", pepper: "Bell pepper", peas: "Pea pod",
  apple: "Red apple", orange: "Tangerine", kiwi: "Kiwi fruit", chocolate: "Chocolate bar", cake: "Birthday cake", honey: "Honey pot", mushroom: "Brown mushroom",
};
const [root] = process.argv.slice(2), out = new URL("../../app/nutrition/drawings/", import.meta.url).pathname;
if (!root) throw new Error("חסרה התיקייה של fluentui-emoji");
await mkdir(out, { recursive: true });
for (const name of DRAWINGS) {
  const folder = `${root}/assets/${FROM[name] ?? name[0].toUpperCase() + name.slice(1).replaceAll("-", " ")}/3D`, [file] = await readdir(folder);
  await sharp(`${folder}/${file}`).resize(128, 128).webp({ quality: 82 }).toFile(`${out}${name}.webp`);
}
await copyFile(`${root}/LICENSE`, `${out}LICENSE.txt`);
console.log(`${DRAWINGS.length} ציורים`);
