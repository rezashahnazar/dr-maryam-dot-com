/** Which notification address belongs to this browser. Read when someone signs out, so nobody is rung on a device they have left. */
const secure = process.env.NODE_ENV === "production";
export const cookieFor = (area: "staff" | "patient") => ({ name: `${secure ? "__Host-" : ""}${area === "staff" ? "clinic" : "me"}-push`, options: { httpOnly: true, sameSite: "strict" as const, secure, path: "/", maxAge: 400 * 86400 } });
