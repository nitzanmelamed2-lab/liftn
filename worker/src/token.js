// אימות הטוקן של Firebase, לפי https://firebase.google.com/docs/auth/admin/verify-id-tokens
import { createRemoteJWKSet, errors, jwtVerify } from "jose";

const googleKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);
const CLOCK_SKEW = 60;

// מחזיר את מזהה המשתמש, או null אם הטוקן לא תקין. תקלה בהורדת המפתחות נזרקת הלאה.
export async function verifiedUid(authorization, projectId) {
  const token = /^Bearer (\S+)$/.exec(authorization ?? "")?.[1];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, googleKeys, {
      algorithms: ["RS256"],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
      requiredClaims: ["exp", "iat", "sub", "auth_time"],
      clockTolerance: CLOCK_SKEW,
    });
    const latest = Date.now() / 1000 + CLOCK_SKEW;
    const valid = typeof payload.sub === "string" && payload.sub !== ""
      && payload.iat <= latest && payload.auth_time <= latest;
    return valid ? payload.sub : null;
  } catch (error) {
    const badToken = error instanceof errors.JOSEError
      && !(error instanceof errors.JWKSTimeout) && error.code !== "ERR_JOSE_GENERIC";
    if (badToken) return null;
    throw error;
  }
}
