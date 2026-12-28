/**
 * The English of what the Persian pages say about treatments and prices. It adds nothing and promises no more.
 * Dr. Maryam should read every line. `title` is what people search for and heads the page in search results.
 */
import type { CareId, GroupId } from "./treatments";

export const groupsEn: Record<GroupId, string> = { injectables: "Injectables", procedures: "Laser and minor surgery", skin: "Skin and hair" };

export const treatmentsEn: Readonly<Record<string, { name: string; title?: string; /** A name that keeps its capital everywhere. */ brand?: true; where?: readonly string[]; line: string; steps: readonly [string, string, string] }>> = {
  botox: { name: "Botox", title: "Botox injections", brand: true, where: ["Forehead", "Between the brows", "Around the eyes", "Underarm"], line: "To soften lines on the forehead, between the brows and around the eyes, and for underarm sweating.",
    steps: ["A nerve signal contracts the muscle and the skin creases", "The injection goes into the muscle, where the line is formed", "Less of the signal arrives; the muscle relaxes and the line softens"] },
  filler: { name: "Dermal filler", title: "Lip and facial filler", where: ["Lips", "Face"], line: "For the shape and volume of the lips and face, in proportion to your features.",
    steps: ["As volume is lost, the surface of the skin sinks", "Gel is placed in the deeper tissue with a cannula", "Volume returns and the surface fills out"] },
  "skin-booster": { name: "Skin boosters and mesogel", title: "Skin boosters", line: "To hydrate the skin and improve its quality.",
    steps: ["Skin that is low in water has a less even surface", "Tiny drops, spread through the dermis", "More water in the tissue and a more even surface"] },
  "collagen-stimulator": { name: "Collagen stimulator", title: "PLLA collagen stimulator", line: "PLLA injections, to firm the skin gradually over a few months.",
    steps: ["With age, there is less collagen and the skin loosens", "PLLA particles are placed deep in the skin", "Over a few months, new collagen forms around them"] },
  mesotherapy: { name: "Mesotherapy", where: ["Skin", "Scalp"], line: "Injection of selected compounds into the surface layer of the skin and scalp.",
    steps: ["The target is the surface layer of the skin", "Fine injections, close together and shallow", "The compound spreads through the upper dermis"] },
  prp: { name: "PRP and PRF", title: "PRP for skin and hair", line: "Platelets from your own blood, used for the skin and hair.",
    steps: ["The platelet-rich part of your own blood is separated", "It is injected beside the hair roots and into the dermis", "The platelets release growth factors"] },

  "co2-laser": { name: "CO2 laser", title: "CO2 laser resurfacing", line: "For resurfacing the skin and for acne scars.",
    steps: ["An uneven surface with acne scars", "Very fine columns of laser, with healthy skin between them", "As it heals, the skin makes new collagen"] },
  subcision: { name: "Subcision with laser", title: "Subcision for acne scars", line: "For sunken acne scars.",
    steps: ["Fibrous bands pull the floor of the scar down", "A needle under the skin releases the bands", "The floor of the scar rises, and laser makes the surface smoother"] },
  "mole-removal": { name: "Mole removal", line: "By surgery or laser, after the mole has been examined.",
    steps: ["A mole: a cluster of pigment cells", "The mole is removed with a suitable margin", "The edges are closed and a fine line remains"] },
  "skin-tag": { name: "Skin tag removal", where: ["Neck", "Underarms", "Eyelids"], line: "For skin tags on the neck, underarms and eyelids.",
    steps: ["A soft growth on a narrow base", "It is removed at the base", "The spot heals"] },
  "skin-biopsy": { name: "Skin biopsy", line: "When a diagnosis needs a laboratory examination.",
    steps: ["An area that needs a closer look", "A small, cylindrical sample is taken", "The sample goes to the laboratory and the spot is closed"] },

  acne: { name: "Acne", title: "Acne treatment", line: "Treatment of active acne, and prevention of the scars it leaves.",
    steps: ["Oil and cells block the pore and cause inflammation", "Treatment targets the blockage and the inflammation", "The pore opens and the skin calms"] },
  melasma: { name: "Melasma and dark spots", title: "Melasma treatment", line: "Identifying the type of dark spot, then a plan for treatment and care.",
    steps: ["More pigment is being made in one area", "Treatment reduces the making of pigment", "The spot fades; protection from the sun continues"] },
  "hair-loss": { name: "Hair loss", title: "Hair loss treatment", line: "Finding the cause, and a treatment that suits it.",
    steps: ["The root has become smaller and the hair thinner", "Treatment targets the cause and the root", "The root becomes stronger and the hair thicker"] },
  "hair-filler": { name: "Hair filler", where: ["Scalp"], line: "Injections into the scalp, alongside the main treatment for hair loss.",
    steps: ["The scalp and its weakened roots", "Shallow injections into the scalp", "Used alongside the main treatment for hair loss"] },
};

export const careEn: Record<CareId, { before: readonly string[]; urgent: string }> = {
  injection: {
    before: ["Pregnancy or breastfeeding", "Blood thinners or a clotting disorder", "Any allergies you have", "Earlier injections or fillers", "An active infection or cold sore where you will be treated"],
    urgent: "If you have severe or increasing pain, shortness of breath, fever, or spreading redness and warmth after an injection, do not wait. Contact the office or emergency services (115 in Iran).",
  },
  procedure: {
    before: ["Blood thinners or a clotting disorder", "Isotretinoin, now or in recent months", "A history of raised scars (keloids)", "Pregnancy or breastfeeding", "Recent sunburn or tanning"],
    urgent: "If the bleeding does not stop, or you see pus, fever, or spreading redness and warmth, do not wait. Contact the office or emergency services (115 in Iran).",
  },
  skin: {
    before: ["All medicines and supplements you take", "Products you put on your skin or hair", "Pregnancy, breastfeeding, or plans for either", "Recent test results, if you have any"],
    urgent: "If you have swelling of the face, shortness of breath or a widespread rash after starting treatment, do not wait. Contact the office or emergency services (115 in Iran).",
  },
};
export const fillerWarningEn = "After a filler injection, blurred or reduced vision, severe pain, or skin that turns white, bluish or mottled is an emergency. Contact the office and emergency services (115 in Iran) at once.";

export const priceGroupsEn: Readonly<Record<string, string>> = { injections: "Injectables", gels: "Gels and collagen stimulators", meso: "Mesotherapy and PRP", laser: "Laser", surgery: "Minor surgery" };
/** Every row of the price list, by its id. A row added there without its English here fails a test. */
export const priceItemsEn: Readonly<Record<string, { name: string; note?: string }>> = {
  "botox-face": { name: "Botox, face or Nefertiti lift" },
  "botox-area": { name: "Botox, one area" },
  "botox-underarm": { name: "Botox, underarms" },
  mesobotox: { name: "Mesobotox, full face" },
  "filler-innofill": { name: "Innovesence and Fiorage filler" },
  "filler-alcaresa": { name: "Alcaresa filler", note: "Not available in Tehran" },
  "filler-pluryal": { name: "Pluryal filler" },
  "filler-juvax": { name: "Juvax filler" },
  "filler-sypha": { name: "Sypha filler" },
  intella: { name: "Intella", note: "Per ml" },
  "filler-body": { name: "Body filler", note: "Per 5 ml pack" },
  hyalase: { name: "British Hyalase", note: "Per vial" },
  "hyalase-half": { name: "British Hyalase, half vial", note: "Only when a half vial is available" },
  "mesogel-luxiva": { name: "Luxiva mesogel", note: "Per ml" },
  "mesogel-perlux": { name: "Perlux mesogel", note: "The whole 3 ml pack, injected over two sessions" },
  "perlux-lip": { name: "Perlux Lip mesogel, for lip rejuvenation" },
  "perlux-nova": { name: "Perlux Nova (Iranian Structura)" },
  profhilo: { name: "Profhilo Classic" },
  "plla-inshape": { name: "PLLA Inshape" },
  "plla-lanluma": { name: "PLLA Lanluma" },
  "prp-scalp": { name: "PRP or PRF, scalp" },
  "prp-face": { name: "PRP or PRF, face" },
  "meso-prp": { name: "Mesotherapy with PRF or PRP" },
  "needling-prp": { name: "Mesoneedling with PRP" },
  alpagina: { name: "Alpagina" },
  "hair-filler": { name: "Hair filler" },
  "meso-df": { name: "Mesotherapy D or F", note: "Per ml" },
  "meso-pdrn": { name: "PDRN mesotherapy", note: "Per ml" },
  "meso-ha": { name: "Mesotherapy with Pluryal Refresh or hyaluronic acid", note: "Per ml" },
  "meso-lightening": { name: "Combined mesotherapy for dark spots" },
  embella: { name: "Embella", note: "Per vial" },
  "co2-face": { name: "CO2 laser, full face" },
  "subcision-co2-face": { name: "Subcision and CO2 laser, full face" },
  biopsy: { name: "Biopsy without stitches" },
  "biopsy-stitched": { name: "Biopsy with stitches" },
  "mole-small": { name: "Surgery for a small mole" },
  "mole-medium": { name: "Surgery for a medium mole" },
  "mole-large": { name: "Surgery for a large mole" },
  "mole-laser-small": { name: "Laser for a small mole" },
  "mole-laser-large": { name: "Laser for a large mole" },
  "tags-5": { name: "Removal of 5 skin tags" },
  "tags-10": { name: "Removal of 10 skin tags" },
};
