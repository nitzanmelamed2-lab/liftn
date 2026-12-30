// סרטון הדגמה לכל אחד מ-24 התרגילים (WRK-11). ליה וניצן בחרו אותם ב-30.12.2026, וה-AI לא מוסיף קישורים.
// הרשימה נפרדת מ-94 סרטוני האימון ומהסינון שלהם. כתובות נבנות רק ב-videos.js.
// original ו-channel הם השם והערוץ בדיוק כמו ב-YouTube, ונבדקים ב-tools/videos/check.mjs.
const NASM = "National Academy of Sports Medicine (NASM)";
const demo = (youtubeId, channel, original) => ({ youtubeId, channel, original });

export const DEMOS = {
  "goblet-squat": demo("nfX7IFK9UNI", NASM, "How to do a Goblet Squat | Proper Form & Technique | NASM"),
  "bulgarian-split-squat": demo("hbw7hdyOpq0", NASM, "How to do a Bulgarian Split Squat | Proper Form & Technique | NASM"),
  "leg-press": demo("cDGOn-yfKJA", NASM, "How to do a Leg Press | Proper Form & Technique | NASM"),
  "romanian-deadlift": demo("QFbZevA7dps", NASM, "How to do a Dumbbell Romanian Deadlift | Proper Form & Technique | NASM"),
  "hip-thrust": demo("grVvryTVQi8", "Fitness Mentors", "How to Do a Barbell Hip Thrust"),
  "good-morning": demo("3sMaBsMd9KI", "Annie Miller", "Barbell Good Morning"),
  "leg-curl": demo("_2Kd0d-JEUM", NASM, "How to do a Seated Leg Curl | Proper Form & Technique | NASM"),
  "hip-abduction": demo("RHP7HhCyu1s", "StrengthLog", "Hip Abduction Machine: Demonstration"),
  "side-lying-hip-abduction": demo("xVSwJhJCsgo", NASM, "How to do a Side-Lying Leg Raise"),
  "lateral-band-walk": demo("M5uxEQH5BUM", NASM, "How to do Lateral Band Walking"),
  "dumbbell-bench-press": demo("AuNRCrdhquE", NASM, "How to do a Two-Arm Dumbbell Chest Press | Proper Form & Technique | NASM"),
  "bench-press": demo("CayG6UYqL8g", NASM, "How to do a Barbell Bench Press | Proper Form & Technique | NASM"),
  "chest-press-machine": demo("ksTNcvc6sKs", "Rehab My Patient", "Seated Chest Press | Machine | Strength and Conditioning Exercises"),
  "push-up": demo("WDIpL0pjun0", NASM, "How to do a Push-Up | Proper Form & Technique | NASM"),
  "shoulder-press": demo("MMjBnEBnZKM", NASM, "How to do a Dumbbell Overhead Press"),
  "barbell-shoulder-press": demo("cGnhixvC8uA", NASM, "How to do a Barbell Overhead Press"),
  "shoulder-press-machine": demo("Pi0wQJVIL1Q", "Muscle Shocker", "Machine Shoulder Press Demo"),
  "lateral-raise": demo("XPPfnSEATJA", NASM, "How to do a Dumbbell Lateral Raise"),
  "lat-pulldown": demo("K_M2gHKTzoM", "Fitness Mentors", "How to Do a Lat Pulldown"),
  "seated-row": demo("k0cTJCfxa0Y", NASM, "How to Do a Seated Machine Row: Close Grip"),
  "dumbbell-row": demo("DmUX88nWClo", NASM, "How to do a Supported Bent-Over Dumbbell Row"),
  "dead-bug": demo("bxn9FBrt4-A", NASM, "How to do a Dead Bug | Proper Form & Technique | NASM"),
  plank: demo("mwlp75MS6Rg", NASM, "How to do a Plank | Proper Form & Technique | NASM"),
  "bird-dog": demo("ZdAHe9_HeEw", NASM, "How to do a Bird Dog | Proper Form & Technique | NASM"),
};
