/** Switches read from the environment. */

/** Made-up patients in memory, for looking around. Only on the preview of the `demo` branch, or when asked for locally. */
export const demo = () =>
  process.env.CLINIC_DEMO === "1" && process.env.VERCEL_ENV !== "production"
  || (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "demo");

/**
 * Notes, treatments, photos, check-ins and the patient's page. They stay off until the host has agreed
 * to hold health records, and are then turned on with CLINICAL_RECORDS=on. Everything else works without them.
 */
export const clinicalOn = () => demo() || process.env.CLINICAL_RECORDS === "on";
