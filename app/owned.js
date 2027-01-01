// כל האוספים תחת users/{uid}. מחיקת חשבון עוברת על הרשימה הזאת.
// בדיקה אוטומטית מוודאת שהיא זהה לאוספים ב-firestore.rules.
// profile אחרון: אם המחיקה נעצרת באמצע, החשבון עדיין מזוהה ואפשר לנסות שוב.
export const OWNED = [
  "goals", "nutritionTargets", "weights", "foodLog", "nutritionDays", "savedMeals", "ownFoods", "nutritionSettings", "proposals", "agentRuns", "agentQuestions", "agentAccess", "agentRequests", "weekPlans", "trainingPlan", "workouts", "activityLog", "steps", "weeklySummaries", "coachMemory", "connectionTest", "profile",
];
