import { DISPENSING_CLASS_LABEL, type DispensingClass } from "@/lib/pharmacy-api";

/** The three lenses the chemist can split an open drawer by. */
export type PharmacySortLens = "treats" | "form" | "class";

export type PharmacySortRecord = {
  id: string;
  name?: string | null;
  genericName?: string | null;
  dosageForm?: string | null;
  dispensingClass?: DispensingClass | null;
};

export type PharmacySortOption = {
  key: string;
  label: string;
  count: number;
};

export type PharmacySortLensChoice = {
  lens: PharmacySortLens;
  label: string;
  options: PharmacySortOption[];
};

type TherapyRule = { label: string; needles: readonly string[] };

/**
 * Finer groups inside the tenant's counters. The labels are the sub-levels already used
 * by the pharmacy's setup vocabulary in category-suggestions.ts. Matching is on the
 * recorded active ingredient, never on a guessed brand: an unknown ingredient stays
 * "Not grouped" instead of landing in a clinical class by accident.
 */
const THERAPY_RULES: Readonly<Record<string, readonly TherapyRule[]>> = {
  "pain & fever": [
    {
      label: "Paracetamol",
      needles: ["paracetamol", "acetaminophen"],
    },
    { label: "Ibuprofen", needles: ["ibuprofen"] },
    { label: "Aspirin", needles: ["aspirin", "acetylsalicylic"] },
  ],
  analgesics: [
    {
      label: "Opioid analgesics",
      needles: [
        "tramadol",
        "morphine",
        "pethidine",
        "fentanyl",
        "tapentadol",
        "codeine",
        "dihydrocodeine",
      ],
    },
    {
      label: "Migraine",
      needles: [
        "sumatriptan",
        "ergotamine",
        "rizatriptan",
        "zolmitriptan",
        "eletriptan",
      ],
    },
    {
      label: "Strong NSAIDs",
      needles: [
        "diclofenac",
        "aceclofenac",
        "ketorolac",
        "meloxicam",
        "etoricoxib",
        "celecoxib",
        "naproxen",
        "piroxicam",
        "indomethacin",
        "mefenamic acid",
        "ketoprofen",
        "nabumetone",
      ],
    },
  ],
  antibiotics: [
    {
      label: "Penicillins",
      needles: [
        "penicillin",
        "amoxicillin",
        "amoxiclav",
        "ampicillin",
        "flucloxacillin",
        "cloxacillin",
        "dicloxacillin",
        "piperacillin",
        "ticarcillin",
      ],
    },
    {
      label: "Cephalosporins",
      needles: [
        "cefalexin",
        "cefuroxime",
        "ceftriaxone",
        "cefixime",
        "cefotaxime",
        "ceftazidime",
        "cefpodoxime",
        "cefepime",
        "cefadroxil",
        "cephalexin",
        "cephradine",
      ],
    },
    {
      label: "Macrolides",
      needles: ["azithromycin", "erythromycin", "clarithromycin", "roxithromycin"],
    },
    {
      label: "Quinolones",
      needles: [
        "ciprofloxacin",
        "levofloxacin",
        "ofloxacin",
        "moxifloxacin",
        "norfloxacin",
        "nalidixic",
      ],
    },
    {
      label: "Tetracyclines",
      needles: ["tetracycline", "doxycycline", "minocycline", "oxytetracycline", "lymecycline"],
    },
    {
      label: "Sulfonamides",
      needles: ["sulfamethoxazole", "cotrimoxazole", "sulfasalazine", "sulfadiazine"],
    },
    {
      label: "Nitroimidazoles",
      needles: ["metronidazole", "tinidazole", "secnidazole", "ornidazole"],
    },
  ],
  antimalarials: [
    {
      label: "Artemisinin combinations",
      needles: ["artemether", "artesunate", "dihydroartemisinin", "artemotil"],
    },
    { label: "Quinine", needles: ["quinine"] },
    {
      label: "Malaria prophylaxis",
      needles: ["mefloquine", "proguanil", "atovaquone", "primaquine"],
    },
    { label: "Malaria tests", needles: ["malaria test", "malaria rapid", "rdt"] },
  ],
  "cough & cold": [
    {
      label: "Cough syrups",
      needles: ["ambroxol", "bromhexine", "dextromethorphan", "guaifenesin", "pholcodine"],
    },
    {
      label: "Decongestants",
      needles: ["pseudoephedrine", "phenylephrine", "xylometazoline", "oxymetazoline"],
    },
    {
      label: "Throat lozenges",
      needles: ["benzydamine", "dequalinium", "amylmetacresol", "chlorhexidine", "lozenge"],
    },
    { label: "Flu remedies", needles: ["flu remedy", "cold relief", "flu relief"] },
  ],
  allergy: [
    {
      label: "Antihistamines",
      needles: [
        "cetirizine",
        "levocetirizine",
        "loratadine",
        "desloratadine",
        "chlorpheniramine",
        "promethazine",
        "fexofenadine",
        "hydroxyzine",
        "diphenhydramine",
      ],
    },
    {
      label: "Nasal sprays",
      needles: ["fluticasone", "mometasone", "beclometasone", "beclomethasone", "nasal spray"],
    },
    {
      label: "Eye drops",
      needles: ["cromoglicate", "olopatadine", "ketotifen", "azelastine", "eye drop"],
    },
    { label: "Adrenaline", needles: ["adrenaline", "epinephrine"] },
  ],
  gastro: [
    {
      label: "PPIs",
      needles: ["omeprazole", "esomeprazole", "pantoprazole", "lansoprazole", "rabeprazole"],
    },
    {
      label: "Antiemetics",
      needles: ["metoclopramide", "ondansetron", "domperidone", "cyclizine", "granisetron"],
    },
    {
      label: "Laxatives",
      needles: ["lactulose", "bisacodyl", "senna", "ispaghula", "psyllium", "macrogol", "glycerol"],
    },
    {
      label: "Antidiarrhoeals",
      needles: ["loperamide", "diphenoxylate", "bismuth", "racecadotril"],
    },
    {
      label: "Antacids",
      needles: ["aluminium hydroxide", "magnesium hydroxide", "calcium carbonate", "ranitidine", "antacid"],
    },
    { label: "ORS", needles: ["oral rehydration", " rehydration salts", "ors "] },
  ],
  "vitamins & supplements": [
    {
      label: "Minerals",
      needles: ["ferrous", "iron ", "folic acid", "zinc", "calcium", "magnesium", "iodine", "selenium"],
    },
    {
      label: "Probiotics",
      needles: ["lactobacillus", "bifidobacterium", "saccharomyces", "probiotic"],
    },
    { label: "Omega oils", needles: ["omega", "fish oil", "cod liver", "evening primrose"] },
    { label: "Protein", needles: ["protein", "whey", "casein"] },
    { label: "Herbal remedies", needles: ["herbal", "ginseng", "garlic", "moringa", "turmeric", "aloe"] },
  ],
  "first aid": [
    { label: "Plasters", needles: ["plaster", "band-aid", "adhesive strip"] },
    { label: "Bandages", needles: ["bandage", "crepe"] },
    { label: "Dressings", needles: ["dressing", "gauze", "cotton wool", "swab"] },
    {
      label: "Antiseptics",
      needles: ["povidone iodine", "iodine", "chlorhexidine", "hydrogen peroxide", "surgical spirit", "cetrimide"],
    },
    { label: "First aid kits", needles: ["first aid kit"] },
  ],
  antifungals: [
    { label: "Oral antifungals", needles: ["fluconazole", "itraconazole", "griseofulvin", "terbinafine tablet"] },
    { label: "Topical antifungals", needles: ["clotrimazole", "miconazole", "ketoconazole", "terbinafine cream"] },
    { label: "Vaginal antifungals", needles: ["clotrimazole pessary", "vaginal tablet", "pessary"] },
  ],
  antiparasitics: [
    { label: "Dewormers", needles: ["albendazole", "mebendazole", "praziquantel", "ivermectin"] },
    { label: "Scabies & lice", needles: ["permethrin", "benzyl benzoate", "lindane"] },
    { label: "Antiprotozoals", needles: ["metronidazole", "tinidazole", "ornidazole"] },
  ],
  diabetes: [
    {
      label: "Oral hypoglycaemics",
      needles: ["metformin", "glibenclamide", "gliclazide", "glimepiride", "sitagliptin", "empagliflozin"],
    },
    { label: "Insulin", needles: ["insulin"] },
    { label: "Testing strips", needles: ["test strip", "testing strip", "glucometer strip"] },
    { label: "Lancets", needles: ["lancet"] },
  ],
  cardiovascular: [
    {
      label: "Antihypertensives",
      needles: [
        "amlodipine",
        "nifedipine",
        "losartan",
        "telmisartan",
        "valsartan",
        "candesartan",
        "enalapril",
        "lisinopril",
        "ramipril",
        "atenolol",
        "bisoprolol",
        "metoprolol",
        "carvedilol",
        "methyldopa",
      ],
    },
    { label: "Statins", needles: ["atorvastatin", "simvastatin", "rosuvastatin", "pravastatin"] },
    {
      label: "Anticoagulants",
      needles: ["warfarin", "rivaroxaban", "apixaban", "dabigatran", "enoxaparin", "heparin"],
    },
    { label: "Heart failure", needles: ["digoxin", "sacubitril", "ivabradine"] },
    { label: "Diuretics", needles: ["furosemide", "hydrochlorothiazide", "spironolactone", "indapamide"] },
  ],
  dermatology: [
    { label: "Acne", needles: ["benzoyl peroxide", "adapalene", "tretinoin", "salicylic acid"] },
    { label: "Eczema & psoriasis", needles: ["hydrocortisone", "betamethasone", "clobetasol", "calamine"] },
    { label: "Sunscreen", needles: ["sunscreen", "sunblock", "spf"] },
    {
      label: "Antiseptics",
      needles: ["povidone iodine", "chlorhexidine", "hydrogen peroxide", "cetrimide"],
    },
    { label: "Creams & ointments", needles: ["cream", "ointment", "gel", "lotion"] },
  ],
  respiratory: [
    { label: "Inhalers", needles: ["inhaler", "inhalation"] },
    { label: "Nebuliser solutions", needles: ["nebuliser", "nebulizer"] },
    {
      label: "Bronchodilators",
      needles: ["salbutamol", "albuterol", "ipratropium", "aminophylline", "theophylline"],
    },
    { label: "Inhaled steroids", needles: ["budesonide", "beclometasone", "fluticasone"] },
  ],
  "mental health": [
    {
      label: "Antidepressants",
      needles: ["amitriptyline", "fluoxetine", "sertraline", "citalopram", "escitalopram", "venlafaxine"],
    },
    { label: "Anxiolytics", needles: ["diazepam", "lorazepam", "alprazolam"] },
    { label: "Antipsychotics", needles: ["haloperidol", "risperidone", "olanzapine", "chlorpromazine"] },
    { label: "Sleep aids", needles: ["zolpidem", "zopiclone"] },
  ],
  "family planning": [
    { label: "Contraceptive pills", needles: ["contraceptive pill", "combined pill", "progestogen only"] },
    { label: "Condoms", needles: ["condom"] },
    { label: "Injectable contraceptives", needles: ["depot medroxyprogesterone", "dmpa", "injectable contraceptive"] },
    { label: "Emergency contraception", needles: ["levonorgestrel", "emergency contraceptive"] },
  ],
  ent: [
    { label: "Ear drops", needles: ["ear drop"] },
    { label: "Nasal drops & sprays", needles: ["nasal drop", "nasal spray", "xylometazoline", "oxymetazoline"] },
    { label: "Throat preparations", needles: ["throat", "lozenge"] },
  ],
  ophthalmic: [
    { label: "Eye drops", needles: ["eye drop", "timolol", "latanoprost", "ciprofloxacin eye"] },
    { label: "Eye ointments", needles: ["eye ointment"] },
    { label: "Eye washes", needles: ["eye wash"] },
  ],
  paediatrics: [
    { label: "Paediatric syrups", needles: ["paediatric syrup", "pediatric syrup", "paediatric suspension"] },
    { label: "Paediatric drops", needles: ["paediatric drop", "pediatric drop"] },
    { label: "ORS", needles: ["oral rehydration", " rehydration salts", "ors "] },
    { label: "Child fever", needles: ["paracetamol syrup", "ibuprofen syrup", "child fever"] },
  ],
  neurology: [
    { label: "Anticonvulsants", needles: ["carbamazepine", "phenobarbitone", "phenytoin", "valproate", "levetiracetam"] },
    { label: "Migraine", needles: ["sumatriptan", "ergotamine", "topiramate"] },
    { label: "Parkinson's", needles: ["levodopa", "carbidopa", "pramipexole"] },
    { label: "Neuropathy", needles: ["gabapentin", "pregabalin"] },
  ],
  endocrine: [
    { label: "Thyroid medicines", needles: ["levothyroxine", "carbimazole", "methimazole"] },
    { label: "Hormone therapy", needles: ["estradiol", "testosterone", "progesterone"] },
    { label: "Corticosteroids", needles: ["prednisolone", "dexamethasone", "hydrocortisone"] },
  ],
  vaccines: [
    { label: "Routine vaccines", needles: ["measles", "polio", "pentavalent", "pcv", "rotavirus"] },
    { label: "Travel vaccines", needles: ["yellow fever", "typhoid"] },
    { label: "Rabies", needles: ["rabies"] },
    { label: "Tetanus", needles: ["tetanus", "td vaccine"] },
  ],
};

const LENS_LABEL: Record<PharmacySortLens, string> = {
  treats: "What it treats",
  form: "Form",
  class: "Class",
};

function normalise(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function containsNeedle(text: string, needles: readonly string[]): boolean {
  return needles.some((needle) => text.includes(needle));
}

/** The active-ingredient family inside a counter, or null when the generic is not known. */
export function pharmacyTreatmentGroup(
  item: Pick<PharmacySortRecord, "genericName">,
  parentCategory: string | null | undefined,
): string | null {
  const rules = THERAPY_RULES[normalise(parentCategory)];
  const generic = normalise(item.genericName);
  if (!rules || !generic) return null;
  for (const rule of rules) {
    if (containsNeedle(generic, rule.needles)) return rule.label;
  }
  return null;
}

/** A form a busy counter reads at a glance: tablets, capsules, liquids, injections, and so on. */
export function pharmacyFormGroup(item: Pick<PharmacySortRecord, "dosageForm" | "name">): string | null {
  const haystack = `${normalise(item.dosageForm)} ${normalise(item.name)}`;
  if (/\b(tablet|tablets|caplet|caplets|tab|tabs)\b/.test(haystack)) return "Tablets";
  if (/\b(capsule|capsules|cap|caps)\b/.test(haystack)) return "Capsules";
  if (/\b(syrup|syrups|suspension|suspensions|elixir)\b/.test(haystack)) return "Syrups & suspensions";
  if (/\b(injection|injections|vial|vials|ampoule|ampoules|infusion)\b/.test(haystack)) return "Injections";
  if (/\b(cream|creams|ointment|ointments|gel|gels|lotion)\b/.test(haystack)) return "Creams & ointments";
  if (/\bdrops?\b/.test(haystack)) return "Drops";
  if (/\b(inhaler|inhalers|inhalation)\b/.test(haystack)) return "Inhalers";
  if (/\b(suppository|suppositories|pessary|pessaries)\b/.test(haystack)) return "Suppositories & pessaries";
  if (/\b(sachet|sachets|powder|powders|granule|granules)\b/.test(haystack)) return "Powders & sachets";
  if (/\b(spray|sprays)\b/.test(haystack)) return "Sprays";
  if (/\b(patch|patches)\b/.test(haystack)) return "Patches";
  if (/\b(lozenge|lozenges)\b/.test(haystack)) return "Lozenges";
  return null;
}

function isFallbackLabel(label: string): boolean {
  return label === "Not grouped" || label === "Other forms" || label === "Not a medicine";
}

export function pharmacySortGroup(
  lens: PharmacySortLens,
  item: PharmacySortRecord,
  parentCategory: string | null | undefined,
): string {
  if (lens === "treats") {
    return pharmacyTreatmentGroup(item, parentCategory) ?? "Not grouped";
  }
  if (lens === "form") {
    return pharmacyFormGroup(item) ?? "Other forms";
  }
  return item.dispensingClass
    ? DISPENSING_CLASS_LABEL[item.dispensingClass]
    : "Not a medicine";
}

/**
 * The lens cards for the open drawer. Only lenses that actually split THIS set of medicines
 * are returned: a form list where every item is a tablet would be decoration, not a sorter.
 */
export function buildPharmacySortLenses(
  items: readonly PharmacySortRecord[],
  parentCategory: string | null | undefined,
): PharmacySortLensChoice[] {
  const out: PharmacySortLensChoice[] = [];
  for (const lens of ["treats", "form", "class"] as const) {
    const counts = new Map<string, number>();
    for (const item of items) {
      const group = pharmacySortGroup(lens, item, parentCategory);
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    if (counts.size < 2) continue;
    const options = [...counts.entries()]
      .map(([key, count]) => ({ key, label: key, count }))
      .sort((a, b) => {
        const aOther = isFallbackLabel(a.label) ? 1 : 0;
        const bOther = isFallbackLabel(b.label) ? 1 : 0;
        if (aOther !== bOther) return aOther - bOther;
        if (lens === "treats") {
          const ruleOrder = THERAPY_RULES[normalise(parentCategory)] ?? [];
          const aOrder = ruleOrder.findIndex((rule) => rule.label === a.label);
          const bOrder = ruleOrder.findIndex((rule) => rule.label === b.label);
          if (aOrder !== bOrder) {
            if (aOrder < 0) return 1;
            if (bOrder < 0) return -1;
            return aOrder - bOrder;
          }
        }
        if (b.count !== a.count) return b.count - a.count;
        return a.label.localeCompare(b.label);
      });
    out.push({ lens, label: LENS_LABEL[lens], options });
  }
  return out;
}
