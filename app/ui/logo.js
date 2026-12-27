// רכיב הלוגו היחיד. להחלפה: מחליפים את הקבצים ב-ui/brand/, ואם היחס השתנה מעדכנים גם את ratio.
// הצבע מגיע מצבע הטקסט סביב הלוגו (theme.css).
const LOGOS = {
  full: { file: "liftn-logo.svg", ratio: 850 / 420 },   // עם הלוטוס: מסך הכניסה
  small: { file: "liftn-logo-small.svg", ratio: 850 / 345 }, // ראש המסכים
};

export function logo(kind, widthRem) {
  const { file, ratio } = LOGOS[kind];
  const node = document.createElement("span");
  node.className = "logo";
  node.setAttribute("role", "img");
  node.setAttribute("aria-label", "LiftN");
  node.style.setProperty("--logo", `url("${new URL(`brand/${file}`, import.meta.url).href}")`);
  node.style.width = `${widthRem}rem`;
  node.style.maxWidth = "100%";
  node.style.aspectRatio = ratio;
  return node;
}
