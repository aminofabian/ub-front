/**
 * Starter taxonomy for new categories — shown as quick picks in the catalog UI.
 * Keys are top-level names; values are typical subcategories.
 */
export const SUGGESTED_CATALOG_CATEGORIES: Record<string, string[]> = {
  Beverages: [
    "Bottled Water",
    "Sodas",
    "Fruit Juices",
    "Energy Drinks",
    "Sports Drinks",
    "Iced Tea",
    "Tea",
    "Coffee",
    "Drinking Chocolate",
    "Malt Drinks",
    "Cordials & Syrups",
  ],
  "Dairy & Refrigerated": [
    "Fresh Milk",
    "Long Life Milk",
    "Flavoured Milk",
    "Yoghurt",
    "Cheese",
    "Butter",
    "Margarine",
    "Cream",
    "Eggs",
  ],
  Bakery: ["Bread", "Buns & Rolls", "Cakes", "Cookies", "Doughnuts"],
  "Cereals & Breakfast": [
    "Breakfast Cereals",
    "Oats",
    "Granola",
    "Muesli",
    "Cornflakes",
    "Porridge Flour",
  ],
  "Grains & Staples": [
    "Rice",
    "Beans",
    "Green Grams",
    "Ndengu",
    "Lentils",
    "Peas",
    "Cow Peas",
    "Soya Beans",
    "Maize",
    "Wheat",
    "Sorghum",
    "Millet",
  ],
  "Flours & Baking": [
    "Maize Flour",
    "Wheat Flour",
    "Self-Raising Flour",
    "Baking Powder",
    "Baking Soda",
    "Yeast",
    "Cake Mixes",
  ],
  "Pantry & Cooking Essentials": [
    "Cooking Oil",
    "Sugar",
    "Salt",
    "Spices",
    "Seasonings",
    "Soup Mixes",
    "Sauces",
    "Condiments",
    "Vinegar",
  ],
  "Pasta & Noodles": ["Pasta", "Spaghetti", "Macaroni", "Instant Noodles"],
  "Canned & Packaged Foods": [
    "Baked Beans",
    "Tomato Paste",
    "Canned Fish",
    "Canned Vegetables",
    "Canned Fruits",
  ],
  "Fresh Produce": ["Vegetables", "Leafy Greens", "Fruits", "Herbs", "Tubers"],
  "Green Grocery": [
    "Tomatoes",
    "Onions",
    "Potatoes",
    "Carrots",
    "Cabbages",
    "Kales (Sukuma Wiki)",
    "Spinach",
    "Capsicums",
    "Cucumbers",
    "Avocados",
    "Bananas",
    "Oranges",
    "Lemons",
  ],
  "Meat, Fish & Eggs": ["Beef", "Chicken", "Sausages", "Fish", "Eggs"],
  "Frozen Foods": [
    "Frozen Chicken",
    "Frozen Fish",
    "Frozen Vegetables",
    "Ice Cream",
  ],
  "Snacks & Confectionery": [
    "Biscuits",
    "Crisps",
    "Nuts",
    "Chocolate",
    "Sweets",
    "Chewing Gum",
    "Popcorn",
  ],
  "Personal Care & Beauty": [
    "Body Lotion",
    "Bath Soap",
    "Shower Gel",
    "Petroleum Jelly",
    "Shampoo",
    "Conditioner",
    "Hair Food",
    "Hair Oil",
    "Toothpaste",
    "Toothbrushes",
    "Deodorants",
    "Sanitary Towels",
    "Razors",
  ],
  "Baby Care": [
    "Diapers",
    "Baby Wipes",
    "Baby Lotion",
    "Baby Powder",
    "Baby Soap",
    "Baby Food",
  ],
  "Laundry & Cleaning": [
    "Washing Powder",
    "Laundry Bars",
    "Fabric Softeners",
    "Bleach",
    "Stain Removers",
    "Dishwashing Liquid",
    "Scouring Pads",
    "Disinfectants",
    "Floor Cleaners",
    "Toilet Cleaners",
  ],
  "Household Supplies": [
    "Toilet Paper",
    "Tissues",
    "Paper Towels",
    "Aluminium Foil",
    "Cling Film",
    "Garbage Bags",
    "Matches",
    "Candles",
    "Mosquito Coils",
  ],
  "Health & Wellness": [
    "Pain Relievers",
    "Cold Medicines",
    "Antacids",
    "Vitamins",
    "First Aid Supplies",
  ],
  "Stationery & School Supplies": [
    "Exercise Books",
    "Pens",
    "Pencils",
    "Markers",
    "Erasers",
    "Rulers",
    "Files",
    "Paper Clips",
    "Staplers",
  ],
  "Mobile & Electronics Accessories": [
    "Airtime",
    "Data Bundles",
    "Batteries",
    "Charging Cables",
    "Chargers",
    "Earphones",
    "Power Banks",
  ],
  "Pet Care": ["Dog Food", "Cat Food", "Pet Treats"],
  "Seasonal & Miscellaneous": [
    "Gift Items",
    "Decorations",
    "Umbrellas",
    "Balloons",
  ],
};

/**
 * Pharmacy / chemist categories: the therapeutic classes a chemist actually groups stock by.
 * The first level is the category the till shows; the second is what a pharmacist drills into.
 * Names follow the counters Kenyan chemists already use, so a shop can adopt the tree as-is.
 */
export const PHARMACY_CATALOG_CATEGORIES: Record<string, string[]> = {
  Allergy: ["Antihistamines", "Nasal sprays", "Eye drops", "Adrenaline"],
  Analgesics: ["Prescription pain relief", "Strong NSAIDs", "Migraine", "Opioid analgesics"],
  Antibiotics: [
    "Penicillins",
    "Cephalosporins",
    "Macrolides",
    "Quinolones",
    "Tetracyclines",
    "Sulfonamides",
    "Nitroimidazoles",
  ],
  Antifungals: ["Oral antifungals", "Topical antifungals", "Vaginal antifungals"],
  Antimalarials: ["Artemisinin combinations", "Quinine", "Malaria prophylaxis", "Malaria tests"],
  Antiparasitics: ["Dewormers", "Scabies & lice", "Antiprotozoals"],
  "Baby care": ["Diapers", "Baby wipes", "Infant formula", "Baby lotion", "Baby soap"],
  Cardiovascular: [
    "Antihypertensives",
    "Statins",
    "Anticoagulants",
    "Heart failure",
    "Diuretics",
  ],
  "Chronic care": [
    "Hypertension care",
    "Diabetes care",
    "Asthma care",
    "Heart care",
    "Thyroid care",
  ],
  Consumables: ["Cotton wool", "Alcohol swabs", "Gloves", "Face masks", "Gauze & dressings"],
  Controlled: ["Schedule 1", "Schedule 2", "Schedule 3", "Schedule 4"],
  "Cough & cold": ["Cough syrups", "Decongestants", "Throat lozenges", "Flu remedies"],
  Dermatology: [
    "Creams & ointments",
    "Antiseptics",
    "Acne",
    "Eczema & psoriasis",
    "Sunscreen",
  ],
  Devices: ["Thermometers", "Blood pressure monitors", "Glucometers & strips", "Nebulisers"],
  Diabetes: ["Oral hypoglycaemics", "Insulin", "Testing strips", "Lancets"],
  ENT: ["Ear drops", "Nasal drops & sprays", "Throat preparations"],
  Endocrine: ["Thyroid medicines", "Hormone therapy", "Corticosteroids"],
  "Family planning": [
    "Contraceptive pills",
    "Condoms",
    "Injectable contraceptives",
    "Emergency contraception",
  ],
  "First aid": ["Plasters", "Bandages", "Dressings", "Antiseptics", "First aid kits"],
  Gastro: ["Antacids", "PPIs", "Antiemetics", "Laxatives", "Antidiarrhoeals", "ORS"],
  "Medical devices": [
    "Syringes & needles",
    "Catheters",
    "IV sets",
    "Surgical instruments",
    "Diagnostic kits",
  ],
  "Mental health": ["Antidepressants", "Anxiolytics", "Antipsychotics", "Sleep aids"],
  Neurology: ["Anticonvulsants", "Migraine", "Parkinson's", "Neuropathy"],
  Ophthalmic: ["Eye drops", "Eye ointments", "Eye washes"],
  Other: ["New products", "Clearance", "Miscellaneous"],
  Paediatrics: ["Paediatric syrups", "Paediatric drops", "ORS", "Child fever"],
  "Pain & fever": ["Paracetamol", "Ibuprofen", "Aspirin", "Fever syrups"],
  "Personal care": ["Soaps", "Sanitisers", "Oral care", "Feminine care", "Shaving"],
  "Reproductive health": ["Pregnancy tests", "Prenatal vitamins", "Period care", "Fertility"],
  Respiratory: ["Inhalers", "Nebuliser solutions", "Bronchodilators", "Inhaled steroids"],
  "Skin care": ["Cleansers", "Moisturisers", "Sunscreen", "Cosmetics"],
  Urology: ["Prostate care", "Urinary antiseptics", "Bladder care"],
  Vaccines: ["Routine vaccines", "Travel vaccines", "Rabies", "Tetanus"],
  Vitamins: ["Vitamin C", "Vitamin D", "B-complex", "Multivitamins"],
  "Vitamins & supplements": ["Minerals", "Probiotics", "Omega oils", "Protein", "Herbal remedies"],
};

/**
 * Generic-name hints for the pharmacy classes, most specific first. A brand name alone is
 * never guessed: a wrong class at the counter is worse than none, so a suggestion only fires
 * when the product name carries a generic ingredient or an unambiguous class word.
 */
const PHARMACY_CLASS_HINTS: ReadonlyArray<{
  category: string;
  needles: readonly string[];
}> = [
  {
    category: "Analgesics",
    needles: [
      "TRAMADOL",
      "MORPHINE",
      "PETHIDINE",
      "FENTANYL",
      "DICLOFENAC",
      "ACECLOFENAC",
      "KETOROLAC",
      "MELOXICAM",
      "ETORICOXIB",
      "CELECOXIB",
      "NAPROXEN",
      "TAPENTADOL",
      "PIROXICAM",
      "INDOMETHACIN",
      "MEFENAMIC ACID",
      "TIZANIDINE",
      "SUMATRIPTAN",
      "ERGOTAMINE",
    ],
  },
  {
    category: "Pain & fever",
    needles: ["PARACETAMOL", "ACETAMINOPHEN", "IBUPROFEN", "ASPIRIN", "PANADOL", "CALPOL", "BRUFEN"],
  },
  {
    category: "Antimalarials",
    needles: [
      "ARTEMETHER",
      "ARTESUNATE",
      "ARTEMOTIL",
      "AMODIAQUINE",
      "LUMEFANTRINE",
      "QUININE",
      "CHLOROQUINE",
      "PRIMAQUINE",
      "MEFLOQUINE",
      "SULFADOXINE",
      "PYRIMETHAMINE",
      "PROGUANIL",
      "ATOVAQUONE",
      "COARTEM",
      "DUOMETHER",
      "MALARONE",
    ],
  },
  {
    category: "Diabetes",
    needles: [
      "INSULIN",
      "METFORMIN",
      "GLIBENCLAMIDE",
      "GLIMEPIRIDE",
      "GLICLAZIDE",
      "SITAGLIPTIN",
      "EMPAGLIFLOZIN",
      "DAPAGLIFLOZIN",
      "PIOGLITAZONE",
      "ACARBOSE",
      "TENEGLIPTIN",
      "GLUCOSE STRIP",
      "TEST STRIP",
      "LANCET",
      "ACCU-CHEK",
      "ACCUCHECK",
      "ACCU CHECK",
    ],
  },
  {
    category: "Endocrine",
    needles: [
      "LEVOTHYROXINE",
      "THYROXINE",
      "CARBIMAZOLE",
      "PROPYLTHIOURACIL",
      "PREDNISOLONE",
      "DEXAMETHASONE",
    ],
  },
  {
    category: "Respiratory",
    needles: [
      "SALBUTAMOL",
      "SALMETEROL",
      "BECLOMETHASONE",
      "BUDESONIDE",
      "FLUTICASONE",
      "MONTELUKAST",
      "AMINOPHYLLINE",
      "THEOPHYLLINE",
      "IPRATROPIUM",
      "TIOTROPIUM",
      "INHALER",
      "NEBULISER SOLUTION",
      "NEBULIZER SOLUTION",
      "OXYGEN",
    ],
  },
  {
    category: "Urology",
    needles: [
      "TAMSULOSIN",
      "FINASTERIDE",
      "DOXAZOSIN",
      "SILDENAFIL",
      "TADALAFIL",
      "DAPOXETINE",
      "NITROFURANTOIN",
      "URINARY",
    ],
  },
  {
    category: "Family planning",
    needles: [
      "CONTRACEPTIVE",
      "LEVONORGESTREL",
      "NORETHISTERONE",
      "MEDROXYPROGESTERONE",
      "DEPO-PROVERA",
      "IMPLANON",
      "POSTINOR",
      "MIFEPRISTONE",
      "MISOPROSTOL",
      "ETHINYLESTRADIOL",
      "CONDOM",
    ],
  },
  {
    category: "Reproductive health",
    needles: ["PREGNANCY TEST", "PRENATAL", "CLOMIPHENE", "OXYTOCIN", "FERTILITY"],
  },
  {
    category: "Vaccines",
    needles: ["VACCINE", "TOXOID", "IMMUNOGLOBULIN", "RABIES"],
  },
  {
    category: "Allergy",
    needles: [
      "CETIRIZINE",
      "CETRIZINE",
      "LEVOCETIRIZINE",
      "LEVOCETRIZINE",
      "LORATADINE",
      "DESLORATADINE",
      "DESLORATIDINE",
      "EBASTINE",
      "OLOPATADINE",
      "FEXOFENADINE",
      "BILASTINE",
      "KETOTIFEN",
      "CHLORPHENAMINE",
      "CHLORPHENIRAMINE",
      "DIPHENHYDRAMINE",
      "HYDROXYZINE",
      "ANTIHISTAMINE",
    ],
  },
  {
    category: "Mental health",
    needles: [
      "SERTRALINE",
      "FLUOXETINE",
      "CITALOPRAM",
      "ESCITALOPRAM",
      "PAROXETINE",
      "VENLAFAXINE",
      "DULOXETINE",
      "MIRTAZAPINE",
      "AMITRIPTYLINE",
      "IMIPRAMINE",
      "DIAZEPAM",
      "ALPRAZOLAM",
      "LORAZEPAM",
      "CLONAZEPAM",
      "BROMAZEPAM",
      "OLANZAPINE",
      "RISPERIDONE",
      "QUETIAPINE",
      "HALOPERIDOL",
      "CHLORPROMAZINE",
      "ZOLPIDEM",
    ],
  },
  {
    category: "Neurology",
    needles: [
      "CARBAMAZEPINE",
      "PHENYTOIN",
      "PHENOBARBITONE",
      "LEVETIRACETAM",
      "LAMOTRIGINE",
      "VALPROATE",
      "GABAPENTIN",
      "PREGABALIN",
      "LEVODOPA",
      "CARBIDOPA",
      "ROPINIROLE",
      "DONEPEZIL",
      "MEMANTINE",
      "BACLOFEN",
    ],
  },
  {
    category: "Antibiotics",
    needles: [
      "AMOXICILLIN",
      "AMOXYCILLIN",
      "AMPICILLIN",
      "CLOXACILLIN",
      "FLUCLOXACILLIN",
      "PENICILLIN",
      "CEFTRIAXONE",
      "CEFUROXIME",
      "CEFIXIME",
      "CEPHALEXIN",
      "CEFADROXIL",
      "AZITHROMYCIN",
      "ERYTHROMYCIN",
      "CLARITHROMYCIN",
      "CIPROFLOXACIN",
      "LEVOFLOXACIN",
      "OFLOXACIN",
      "NORFLOXACIN",
      "MOXIFLOXACIN",
      "DOXYCYCLINE",
      "TETRACYCLINE",
      "METRONIDAZOLE",
      "TINIDAZOLE",
      "COTRIMOXAZOLE",
      "CO-TRIMOXAZOLE",
      "SULFAMETHOXAZOLE",
      "TRIMETHOPRIM",
      "SEPTRIN",
      "GENTAMICIN",
      "CLINDAMYCIN",
      "VANCOMYCIN",
      "LINEZOLID",
      "CHLORAMPHENICOL",
      "CEFPODOXIME",
      "SULBACTAM",
      "FOSFOMYCIN",
      "CO-AMOXICLAV",
      "AMOXYCLAV",
      "AMOXICL",
      "CLAVULANIC",
      "ORNIDAZOLE",
      "ORNID",
      "AMOXICLAV",
      "CIPRO",
      "OFLOX",
    ],
  },
  {
    category: "Antifungals",
    needles: [
      "FLUCONAZOLE",
      "ITRACONAZOLE",
      "KETOCONAZOLE",
      "CLOTRIMAZOLE",
      "MICONAZOLE",
      "ECONAZOLE",
      "VORICONAZOLE",
      "TERBINAFINE",
      "GRISEOFULVIN",
      "NYSTATIN",
    ],
  },
  {
    category: "Antiparasitics",
    needles: [
      "ALBENDAZOLE",
      "MEBENDAZOLE",
      "IVERMECTIN",
      "PRAZIQUANTEL",
      "NICLOSAMIDE",
      "LEVAMISOLE",
      "DIETHYLCARBAMAZINE",
      "PERMETHRIN",
      "BENZYL BENZOATE",
    ],
  },
  {
    category: "Cardiovascular",
    needles: [
      "AMLODIPINE",
      "NIFEDIPINE",
      "FELODIPINE",
      "LISINOPRIL",
      "ENALAPRIL",
      "RAMIPRIL",
      "LOSARTAN",
      "VALSARTAN",
      "TELMISARTAN",
      "CANDESARTAN",
      "IRBESARTAN",
      "ATENOLOL",
      "METOPROLOL",
      "BISOPROLOL",
      "CARVEDILOL",
      "PROPRANOLOL",
      "FUROSEMIDE",
      "FRUSEMIDE",
      "HYDROCHLOROTHIAZIDE",
      "SPIRONOLACTONE",
      "ATORVASTATIN",
      "ROSUVASTATIN",
      "SIMVASTATIN",
      "PRAVASTATIN",
      "CLOPIDOGREL",
      "WARFARIN",
      "RIVAROXABAN",
      "APIXABAN",
      "DIGOXIN",
      "ISOSORBIDE",
      "HYDRALAZINE",
      "METHYLDOPA",
      "NITROGLYCERIN",
      "GLYCERYL TRINITRATE",
      "TORSEMIDE",
      "EPLERENONE",
      "ENOXAPARINE",
      "BEMPEDOIC",
    ],
  },
  {
    category: "Gastro",
    needles: [
      "OMEPRAZOLE",
      "ESOMEPRAZOLE",
      "LANSOPRAZOLE",
      "PANTOPRAZOLE",
      "RANITIDINE",
      "CIMETIDINE",
      "FAMOTIDINE",
      "ANTACID",
      "MAGNESIUM TRISILICATE",
      "ALUMINIUM HYDROXIDE",
      "ALUMINUM HYDROXIDE",
      "ORAL REHYDRATION",
      "ORS SACHET",
      "LOPERAMIDE",
      "BISACODYL",
      "SENNA",
      "LACTULOSE",
      "METOCLOPRAMIDE",
      "ONDANSETRON",
      "DOMPERIDONE",
      "HYOSCINE",
      "BUSCOPAN",
      "DROTAVERINE",
      "MEBEVERINE",
      "SUCRALFATE",
      "PYLORI",
    ],
  },
  {
    category: "Dermatology",
    needles: [
      "BETAMETHASONE",
      "HYDROCORTISONE",
      "CLOBETASOL",
      "MOMETASONE",
      "CALAMINE",
      "BENZOYL PEROXIDE",
      "SALICYLIC ACID",
      "FUSIDIC ACID",
      "MUPIROCIN",
      "SILVER SULFADIAZINE",
      "POVIDONE IODINE",
      "GENTIAN VIOLET",
      "CHLORHEXIDINE",
    ],
  },
  {
    category: "Ophthalmic",
    needles: [
      "EYE DROP",
      "EYE OINTMENT",
      "EYE WASH",
      "OPHTHALMIC",
      "ARTIFICIAL TEARS",
      "REFRESH TEARS",
      "TIMOLOL",
      "LATANOPROST",
      "TROPICAMIDE",
      "CYCLOPENTOLATE",
    ],
  },
  {
    category: "Cough & cold",
    needles: [
      "COUGH",
      "DECONGESTANT",
      "PSEUDOEPHEDRINE",
      "XYLOMETAZOLINE",
      "OXYMETAZOLINE",
      "LOZENGE",
      "MENTHOL",
      "GUAIFENESIN",
      "BROMHEXINE",
      "AMBROXOL",
      "ACETYLCYSTEINE",
      "CARBOCISTEINE",
      "DEXTROMETHORPHAN",
    ],
  },
  {
    category: "ENT",
    needles: [
      "EAR DROP",
      "OTIC DROP",
      "NASAL DROP",
      "NASAL SPRAY",
      "THROAT SPRAY",
      "BETAHISTINE",
    ],
  },
  {
    category: "Baby care",
    needles: [
      "DIAPER",
      "NAPPY",
      "BABY WIPE",
      "INFANT FORMULA",
      "BABY LOTION",
      "BABY SOAP",
      "BABY POWDER",
      "BABY OIL",
    ],
  },
  {
    category: "Paediatrics",
    needles: ["PAEDIATRIC", "PEDIATRIC"],
  },
  {
    category: "Consumables",
    needles: ["COTTON WOOL", "ALCOHOL SWAB", "GLOVE", "FACE MASK", "SURGICAL MASK", "GAUZE"],
  },
  {
    category: "Medical devices",
    needles: [
      "SYRINGE",
      "NEEDLE",
      "CATHETER",
      "CANNULA",
      "IV SET",
      "INFUSION SET",
      "URINE BAG",
      "NASOGASTRIC",
      "ENDOTRACHEAL",
      "DIAGNOSTIC KIT",
    ],
  },
  {
    category: "Devices",
    needles: [
      "THERMOMETER",
      "BLOOD PRESSURE MONITOR",
      "GLUCOMETER",
      "OXYMETER",
      "PULSE OXIMETER",
      "STETHOSCOPE",
      "NEBULISER",
      "NEBULIZER",
    ],
  },
  {
    category: "First aid",
    needles: [
      "PLASTER",
      "BANDAGE",
      "DRESSING",
      "FIRST AID",
      "ELASTOPLAST",
      "CREPE BANDAGE",
    ],
  },
  {
    category: "Personal care",
    needles: [
      "SOAP",
      "SANITISER",
      "SANITIZER",
      "TOOTHPASTE",
      "TOOTHBRUSH",
      "DEODORANT",
      "SHAVING",
      "RAZOR",
      "SANITARY PAD",
      "SANITARY TOWEL",
      "SHAMPOO",
      "CONDITIONER",
    ],
  },
  {
    category: "Skin care",
    needles: [
      "CLEANSER",
      "MOISTURISER",
      "MOISTURIZER",
      "SUNSCREEN",
      "SUNBLOCK",
      "PETROLEUM JELLY",
      "VASELINE",
      "BODY LOTION",
      "HAND CREAM",
    ],
  },
  {
    category: "Vitamins",
    needles: [
      "VITAMIN",
      "FOLIC ACID",
      "FERROUS",
      "FERRIC",
      "ASCORBIC",
      "CALCIUM CARBONATE",
      "CALCIUM TAB",
      "CALCIUM",
      "ZINC SULPHATE",
      "ZINC TAB",
      "IRON TAB",
      "IRON SYRUP",
      "MULTIVITAMIN",
      "MULTIVIT",
    ],
  },
  {
    category: "Vitamins & supplements",
    needles: ["PROBIOTIC", "OMEGA", "COD LIVER", "PROTEIN", "HERBAL", "GINSENG", "GLUCOSAMINE", "COLLAGEN"],
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * One matcher per class. A leading boundary and an optional plural make "NEEDLE" match
 * "NEEDLES" without matching inside "ENVIRONMENT". No lookbehind: iPadOS 15 would throw.
 */
const PHARMACY_CLASS_MATCHERS = PHARMACY_CLASS_HINTS.map((hint) => ({
  category: hint.category,
  pattern: new RegExp(
    `(?:^|[^A-Z0-9])(?:${hint.needles.map(escapeRegex).join("|")})(?:S|ES)?(?![A-Z0-9])`,
    "i",
  ),
  // The same needles individually, so a match can name the generic it found.
  needles: hint.needles.map((generic) => ({
    generic,
    pattern: new RegExp(
      `(?:^|[^A-Z0-9])${escapeRegex(generic)}(?:S|ES)?(?![A-Z0-9])`,
      "i",
    ),
  })),
}));

/**
 * The first generic a text names, and the class it belongs to. Used to learn a brand's generic
 * from the pack's own "(GENERIC)" rows, and to resolve a brand through the class hints.
 */
export function matchPharmacyGeneric(text: string): {
  category: string;
  generic: string;
} | null {
  const haystack = text.trim().toUpperCase().replace(/\s+/g, " ");
  if (!haystack) {
    return null;
  }
  for (const matcher of PHARMACY_CLASS_MATCHERS) {
    if (!(matcher.category in PHARMACY_CATALOG_CATEGORIES)) {
      continue;
    }
    for (const needle of matcher.needles) {
      if (needle.pattern.test(haystack)) {
        return { category: matcher.category, generic: needle.generic };
      }
    }
  }
  return null;
}

/**
 * The words in a product name that could be a brand: split on anything but letters/digits,
 * drop a trailing strength number ("ABRICET10" → "ABRICET"), and keep letter-led words of
 * three or more characters ("ABZ", "PANADOL"). Form words are harmless: the brand map is
 * curated, so "TABS" is never a key.
 */
export function pharmacyBrandTokens(name: string): string[] {
  return name
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .map((token) => token.replace(/\d+$/, ""))
    .filter((token) => token.length >= 3 && /^[A-Z]/.test(token));
}

/**
 * Brand → the generic (or product-class hint) its pack rows name. Two sources, both
 * conservative:
 *
 * - the pack's own "BRAND (GENERIC)" rows (and "GENERIC (BRAND)" rows read backwards), keeping
 *   a brand only when its rows agree on one generic and the brand would classify a row that
 *   the name alone misses;
 * - a small curated set of widely used chemist brands (Augmentin, Candid, Durex, Betadine, …)
 *   whose generic is not ambiguous.
 *
 * Form words, colours, manufacturers and brands whose rows disagree are deliberately absent.
 * A brand missing here stays unclassified for the bulk setter rather than being guessed.
 */
export const PHARMACY_BRAND_GENERICS: Readonly<Record<string, string>> = {
  ACE: "PARACETAMOL",
  ACP: "ACECLOFENAC",
  ACTIDROX: "CEFADROXIL",
  ADIFLAM: "DICLOFENAC",
  AGYCIN: "AZITHROMYCIN",
  ALTRINE: "CETRIZINE",
  AMIZOLE: "METRONIDAZOLE",
  AMOKLAVIN: "AMOXICLAV",
  AMPICLOX: "AMPICILLIN",
  ANAMOL: "PARACETAMOL",
  ANGILOCK: "LOSARTAN",
  ANTHELIOS: "SUNSCREEN",
  ARBITEL: "TELMISARTAN",
  ARTESIANE: "ARTEMETHER",
  ASOMEX: "AMLODIPINE",
  ATORID: "ATORVASTATIN",
  AUGMENTIN: "AMOXICLAV",
  AVAS: "ATORVASTATIN",
  BEDOIC: "BEMPEDOIC",
  BEECOX: "CELECOXIB",
  BETADINE: "POVIDONE IODINE",
  BIOTRIM: "COTRIMOXAZOLE",
  BULKOT: "CLOTRIMAZOLE",
  CANDID: "CLOTRIMAZOLE",
  CANDISTAT: "CLOTRIMAZOLE",
  CEFURONET: "CEFUROXIME",
  CELONAL: "CELECOXIB",
  CENTRAMIX: "MULTIVITAMIN",
  CERAVE: "MOISTURIZER",
  CETLEVO: "LEVOCETIRIZINE",
  CHX: "CHLORHEXIDINE",
  CLAMOXIN: "AMOXICLAV",
  CLONAZ: "CLONAZEPAM",
  CLOTRINE: "CLOTRIMAZOLE",
  COMBIVAS: "ROSUVASTATIN",
  COTRICEL: "COTRIMOXAZOLE",
  COX: "CELECOXIB",
  COXIRAV: "ETORICOXIB",
  CRECHE: "MULTIVIT",
  CYTOCLAV: "AMOXICILLIN",
  DAPIGA: "DAPAGLIFLOZIN",
  DAWAFLOX: "FLUCLOXACILLIN",
  DERMOL: "MOISTURIZER",
  DOXAFIN: "DESLORATIDINE",
  DUREX: "CONDOM",
  EMITOSS: "ONDANSETRON",
  EMITRON: "ONDANSETRON",
  ENCARDIL: "ENALAPRIL",
  ENERVIT: "MULTIVITAMIN",
  EPIMAX: "MOISTURIZER",
  ERYTHROX: "ERYTHROMYCIN",
  ESOSE: "ESOMEPRAZOLE",
  ESPLUS: "ESOMEPRAZOLE",
  ETODAY: "ETORICOXIB",
  FEVAPYN: "IBUPROFEN",
  FLAGIN: "METRONIDAZOLE",
  FLUBIOTIC: "FLUCLOXACILLIN",
  FLUGONE: "FLUCONAZOLE",
  FUCLEAR: "TERBINAFINE",
  GACET: "PARACETAMOL",
  GAMOK: "CO-AMOXICLAV",
  GLIFEMPA: "EMPAGLIFLOZIN",
  GLIPITA: "METFORMIN",
  GLUCOMET: "METFORMIN",
  GLUDOWN: "METFORMIN",
  GUCEFOR: "CEFUROXIME",
  IBRIS: "IRBESARTAN",
  KEMOXYL: "AMOXICILLIN",
  KIDPRED: "PREDNISOLONE",
  KIFARU: "SILDENAFIL",
  LAEKIT: "PYLORI",
  LETRAX: "LEVAMISOLE",
  LEVEGET: "LEVETIRACETAM",
  LEVIPIL: "LEVETIRACETAM",
  LOFNAC: "DICLOFENAC",
  METROGYL: "METRONIDAZOLE",
  MICROMOL: "PARACETAMOL",
  NAYGRA: "SILDENAFIL",
  NEXIOLE: "ESOMEPRAZOLE",
  NUTRILEAGUE: "VITAMIN",
  ODICEF: "CEFTRIAXONE",
  OLCORT: "HYDROCORTISONE",
  OLFEN: "DICLOFENAC",
  OMIS: "OMEPRAZOLE",
  ONDEM: "ONDANSETRON",
  ONDEX: "ONDANSETRON",
  ORS: "ORAL REHYDRATION",
  OSMOLAX: "LACTULOSE",
  PACLOF: "PARACETAMOL",
  PAN: "PANTOPRAZOLE",
  PEN: "PENICILLIN",
  PIRINOX: "CHLORPHENIRAMINE",
  PRED: "PREDNISOLONE",
  PREGNACARE: "PRENATAL",
  PRENURA: "PREGABALIN",
  PROTAS: "ESOMEPRAZOLE",
  QUIPORE: "DRESSING",
  RIVAXIME: "CEFIXIME",
  ROVISTA: "ROSUVASTATIN",
  ROZITH: "AZITHROMYCIN",
  SENSODYNE: "TOOTHPASTE",
  TANZOL: "ALBENDAZOLE",
  TAPAL: "TAPENTADOL",
  TELMICOS: "TELMISARTAN",
  TERBICARE: "TERBINAFINE",
  TERMINUS: "TERBINAFINE",
  TORAMIN: "CHLORPHENIRAMINE",
  TORY: "ETORICOXIB",
  TRIMOXOL: "COTRIMOXAZOLE",
  TRIOFEN: "IBUPROFEN",
  TROGYL: "METRONIDAZOLE",
  TULAC: "LACTULOSE",
  VOMIKIND: "ONDANSETRON",
  WELLMAN: "MULTIVITAMIN",
  WOMBIT: "ALBENDAZOLE",
  XIFIX: "CEFIXIME",
  ZAHA: "AZITHROMYCIN",
  ZARTAN: "TELMISARTAN",
  ZINCOS: "ZINC TAB",
  ZITHROX: "AZITHROMYCIN",
  ZOFEN: "ACECLOFENAC",
  ZOFRA: "ONDANSETRON",
  ZURIVITE: "MULTIVITAMIN",
};

/**
 * The counter category a pharmacy product most likely belongs to, or null when neither the
 * name nor a known brand names a generic. Brand-only names with no entry deliberately return
 * null rather than guess.
 */
export function suggestPharmacyCategory(name: string): string | null {
  const haystack = name.trim().toUpperCase().replace(/\s+/g, " ");
  if (!haystack) {
    return null;
  }
  for (const matcher of PHARMACY_CLASS_MATCHERS) {
    if (!(matcher.category in PHARMACY_CATALOG_CATEGORIES)) {
      continue;
    }
    if (matcher.pattern.test(haystack)) {
      return matcher.category;
    }
  }
  for (const token of pharmacyBrandTokens(haystack)) {
    const generic = PHARMACY_BRAND_GENERICS[token];
    if (!generic) {
      continue;
    }
    const match = matchPharmacyGeneric(generic);
    if (match) {
      return match.category;
    }
  }
  return null;
}

/**
 * The shop category a global-catalog product should land in, when one fits: the tenant
 * category the global category names, or — for a chemist — the therapeutic class its generic
 * names. Undefined means leave it for the bulk setter rather than guess.
 */
export function suggestedTenantCategoryId(
  productName: string,
  tenantCategorySlugHint: string | null | undefined,
  tenantCategories: readonly { id: string; name: string; slug: string }[],
  pharmacy: boolean,
): string | undefined {
  const slug = tenantCategorySlugHint?.trim();
  if (slug) {
    const bySlug = tenantCategories.find((category) => category.slug === slug);
    if (bySlug) {
      return bySlug.id;
    }
  }
  if (!pharmacy) {
    return undefined;
  }
  const className = suggestPharmacyCategory(productName);
  if (!className) {
    return undefined;
  }
  return tenantCategories.find(
    (category) => category.name.trim().toLowerCase() === className.toLowerCase(),
  )?.id;
}

const SUGGESTION_SUB_SEP = "\u001f";

/**
 * The slug the catalog API derives from a category name ("Cough & cold" → "cough-cold").
 * Onboarding uses it to recognise a category that already exists before creating it.
 */
export function categoryNameToSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function suggestionTopKey(parent: string): string {
  return `top:${parent}`;
}

export function suggestionSubKey(parent: string, child: string): string {
  return `sub:${parent}${SUGGESTION_SUB_SEP}${child}`;
}

export function parseSuggestionSubKey(restAfterSubPrefix: string): {
  parentName: string;
  childName: string;
} {
  const i = restAfterSubPrefix.indexOf(SUGGESTION_SUB_SEP);
  if (i < 0) {
    return { parentName: restAfterSubPrefix, childName: "" };
  }
  return {
    parentName: restAfterSubPrefix.slice(0, i),
    childName: restAfterSubPrefix.slice(i + SUGGESTION_SUB_SEP.length),
  };
}

export function keysForSuggestedGroups(
  groups: readonly string[],
  departments: Record<string, string[]> = SUGGESTED_CATALOG_CATEGORIES,
): string[] {
  const keys: string[] = [];
  for (const parent of groups) {
    const children = departments[parent];
    if (!children) {
      continue;
    }
    keys.push(suggestionTopKey(parent));
    for (const child of children) {
      keys.push(suggestionSubKey(parent, child));
    }
  }
  return keys;
}

export function isSuggestedCategoryInCatalog(
  name: string,
  catalogNameLowerSet: ReadonlySet<string>,
): boolean {
  const key = name.trim().toLowerCase();
  return key.length > 0 && catalogNameLowerSet.has(key);
}

/** Departments and subcategories the user has not already created (case-insensitive name match). */
export function filterSuggestedDepartments(
  catalogNameLowerSet: ReadonlySet<string>,
  departments: Record<string, string[]> = SUGGESTED_CATALOG_CATEGORIES,
): [parent: string, children: string[]][] {
  const out: [string, string[]][] = [];
  for (const [parent, children] of Object.entries(departments)) {
    const parentInCatalog = isSuggestedCategoryInCatalog(parent, catalogNameLowerSet);
    const availableChildren = children.filter(
      (child) => !isSuggestedCategoryInCatalog(child, catalogNameLowerSet),
    );
    if (parentInCatalog && availableChildren.length === 0) {
      continue;
    }
    out.push([parent, availableChildren]);
  }
  return out;
}

export function suggestionKeysForDepartment(
  parent: string,
  children: readonly string[],
  catalogNameLowerSet: ReadonlySet<string>,
): string[] {
  const keys: string[] = [];
  if (!isSuggestedCategoryInCatalog(parent, catalogNameLowerSet)) {
    keys.push(suggestionTopKey(parent));
  }
  for (const child of children) {
    if (!isSuggestedCategoryInCatalog(child, catalogNameLowerSet)) {
      keys.push(suggestionSubKey(parent, child));
    }
  }
  return keys;
}

/** Drop pick keys that point at categories already in the catalog. */
export function filterSuggestionPickKeys(
  pickKeys: readonly string[],
  catalogNameLowerSet: ReadonlySet<string>,
): string[] {
  return pickKeys.filter((key) => {
    if (key.startsWith("top:")) {
      const name = key.slice(4).trim();
      return name.length > 0 && !isSuggestedCategoryInCatalog(name, catalogNameLowerSet);
    }
    if (key.startsWith("sub:")) {
      const { childName } = parseSuggestionSubKey(key.slice(4));
      return (
        childName.trim().length > 0 &&
        !isSuggestedCategoryInCatalog(childName, catalogNameLowerSet)
      );
    }
    return true;
  });
}

export type CategoryStarterKit = {
  id: string;
  label: string;
  hint: string;
  emoji: string;
  groups: readonly string[];
};

/** One-tap starter kits for the bulk category picker. */
export const CATEGORY_STARTER_KITS: readonly CategoryStarterKit[] = [
  {
    id: "full-grocery",
    label: "Full grocery",
    hint: "All departments",
    emoji: "🛒",
    groups: Object.keys(SUGGESTED_CATALOG_CATEGORIES),
  },
  {
    id: "mini-mart",
    label: "Mini mart",
    hint: "Everyday staples",
    emoji: "🏪",
    groups: [
      "Beverages",
      "Snacks & Confectionery",
      "Dairy & Refrigerated",
      "Bakery",
      "Pantry & Cooking Essentials",
      "Personal Care & Beauty",
      "Laundry & Cleaning",
      "Household Supplies",
    ],
  },
  {
    id: "fresh-market",
    label: "Fresh market",
    hint: "Produce & protein",
    emoji: "🥬",
    groups: [
      "Fresh Produce",
      "Green Grocery",
      "Meat, Fish & Eggs",
      "Dairy & Refrigerated",
    ],
  },
  {
    id: "household",
    label: "Household",
    hint: "Home & cleaning",
    emoji: "🧴",
    groups: [
      "Laundry & Cleaning",
      "Household Supplies",
      "Personal Care & Beauty",
      "Baby Care",
    ],
  },
];

/** One-tap pharmacy starter kits. The full set mirrors a chemist's counter categories. */
export const PHARMACY_CATEGORY_STARTER_KITS: readonly CategoryStarterKit[] = [
  {
    id: "pharmacy",
    label: "Full pharmacy",
    hint: "Every counter category",
    emoji: "💊",
    groups: Object.keys(PHARMACY_CATALOG_CATEGORIES),
  },
  {
    id: "front-shop",
    label: "Front shop",
    hint: "Over the counter",
    emoji: "🧴",
    groups: [
      "Pain & fever",
      "Cough & cold",
      "Allergy",
      "Gastro",
      "Vitamins",
      "Vitamins & supplements",
      "First aid",
      "Consumables",
      "Devices",
      "Personal care",
      "Skin care",
      "Baby care",
      "Family planning",
      "Vaccines",
    ],
  },
  {
    id: "dispensary",
    label: "Dispensary",
    hint: "Prescription & chronic",
    emoji: "🩺",
    groups: [
      "Analgesics",
      "Antibiotics",
      "Antifungals",
      "Antimalarials",
      "Antiparasitics",
      "Cardiovascular",
      "Chronic care",
      "Diabetes",
      "Endocrine",
      "Respiratory",
      "Dermatology",
      "Ophthalmic",
      "ENT",
      "Paediatrics",
      "Mental health",
      "Neurology",
      "Urology",
      "Reproductive health",
      "Controlled",
      "Medical devices",
      "Other",
    ],
  },
];

/**
 * The category tree and starter kits a shop should be offered. A chemist is never shown the
 * grocery aisles, and a mini-mart is never shown the dispensary. Unknown formats keep retail.
 */
export function suggestedCategoriesForStoreTypes(
  storeTypes: readonly string[] | null | undefined,
): {
  departments: Record<string, string[]>;
  kits: readonly CategoryStarterKit[];
  emoji: Record<string, string>;
} {
  if ((storeTypes ?? []).includes("pharmacy")) {
    return {
      departments: PHARMACY_CATALOG_CATEGORIES,
      kits: PHARMACY_CATEGORY_STARTER_KITS,
      emoji: PHARMACY_DEPARTMENT_EMOJI,
    };
  }
  return {
    departments: SUGGESTED_CATALOG_CATEGORIES,
    kits: CATEGORY_STARTER_KITS,
    emoji: SUGGESTED_DEPARTMENT_EMOJI,
  };
}

/** Visual cue per department in the bulk picker. */
export const SUGGESTED_DEPARTMENT_EMOJI: Record<string, string> = {
  Beverages: "🥤",
  "Dairy & Refrigerated": "🥛",
  Bakery: "🥖",
  "Cereals & Breakfast": "🥣",
  "Grains & Staples": "🌾",
  "Flours & Baking": "🧁",
  "Pantry & Cooking Essentials": "🫒",
  "Pasta & Noodles": "🍝",
  "Canned & Packaged Foods": "🥫",
  "Fresh Produce": "🍎",
  "Green Grocery": "🥬",
  "Meat, Fish & Eggs": "🥩",
  "Frozen Foods": "🧊",
  "Snacks & Confectionery": "🍫",
  "Personal Care & Beauty": "💄",
  "Baby Care": "👶",
  "Laundry & Cleaning": "🧼",
  "Household Supplies": "🏠",
  "Health & Wellness": "💊",
  "Stationery & School Supplies": "✏️",
  "Mobile & Electronics Accessories": "📱",
  "Pet Care": "🐾",
  "Seasonal & Miscellaneous": "🎁",
};

/** Visual cue per pharmacy department in the bulk picker. */
export const PHARMACY_DEPARTMENT_EMOJI: Record<string, string> = {
  Allergy: "🤧",
  Analgesics: "💊",
  Antibiotics: "🦠",
  Antifungals: "🍄",
  Antimalarials: "🦟",
  Antiparasitics: "🪱",
  "Baby care": "👶",
  Cardiovascular: "❤️",
  "Chronic care": "📋",
  Consumables: "🧻",
  Controlled: "🔒",
  "Cough & cold": "😷",
  Dermatology: "🧴",
  Devices: "🩺",
  Diabetes: "🩸",
  ENT: "👂",
  Endocrine: "⚖️",
  "Family planning": "👨‍👩‍👧",
  "First aid": "🩹",
  Gastro: "🍽️",
  "Medical devices": "🩺",
  "Mental health": "🧠",
  Neurology: "⚡",
  Ophthalmic: "👁️",
  Other: "📦",
  Paediatrics: "🧒",
  "Pain & fever": "🌡️",
  "Personal care": "🧼",
  "Reproductive health": "🤰",
  Respiratory: "🫁",
  "Skin care": "✨",
  Urology: "🚻",
  Vaccines: "💉",
  Vitamins: "🍊",
  "Vitamins & supplements": "🧪",
};
