export type AccountCategory = "personal" | "business" | "professional";

export type RegistrationDraft = {
  fullName: string;
  email: string;
  password: string;
  dateOfBirth: string; // YYYY-MM-DD
  accountType: AccountCategory;
  country: string;
  location: string;
  businessOrProfessionName: string;
};

const ALLOWED_TITLES = ["Dr.", "Prof.", "Mr.", "Mrs.", "Ms.", "Rev."];
const EMOJI_OR_SYMBOL_REGEX =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\d_=+*/\\|<>^~`@#$%&()[\]{}!?]/u;

function normalizeTitleToken(token: string): string | null {
  const cleaned = token.replace(/\.+$/, "").toLowerCase();
  const match = ALLOWED_TITLES.find(
    (t) => t.replace(/\.+$/, "").toLowerCase() === cleaned
  );
  return match ?? null;
}

function capitalizeWord(word: string): string {
  return word
    .split("-")
    .map((part) =>
      part.length === 0
        ? ""
        : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()
    )
    .join("-");
}

/**
 * Validates and normalizes PojaX T-N names:
 * - Rejects emojis, numbers, and disallowed symbols
 * - Allows approved titles only at the beginning
 * - Allows up to three name components (excluding leading title)
 * - Normalizes capitalization
 */
export function validateAndNormalizeName(rawName: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = rawName.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    return { valid: false, normalized: "", error: "Full name is required." };
  }

  if (EMOJI_OR_SYMBOL_REGEX.test(trimmed)) {
    return {
      valid: false,
      normalized: "",
      error: "Name cannot contain emojis, numbers, or special symbols.",
    };
  }

  const tokens = trimmed.split(" ");
  let titlePrefix: string | null = null;
  let nameTokens = tokens;

  const firstAsTitle = normalizeTitleToken(tokens[0]);
  if (firstAsTitle) {
    titlePrefix = firstAsTitle;
    nameTokens = tokens.slice(1);
  }

  // Ensure titles are not placed in the middle or end
  for (const tok of nameTokens) {
    if (normalizeTitleToken(tok)) {
      return {
        valid: false,
        normalized: "",
        error:
          "Titles such as Dr. or Prof. must appear at the beginning of the name.",
      };
    }
  }

  if (nameTokens.length < 1 || nameTokens.length > 3) {
    return {
      valid: false,
      normalized: "",
      error:
        "Please enter between 1 and 3 name components (excluding any title).",
    };
  }

  for (const part of nameTokens) {
    if (!/^[A-Za-z'-]{2,30}$/.test(part)) {
      return {
        valid: false,
        normalized: "",
        error:
          "Each name part must contain letters, hyphens, or apostrophes only.",
      };
    }
  }

  const formattedParts = nameTokens.map(capitalizeWord);
  const normalized = titlePrefix
    ? `${titlePrefix} ${formattedParts.join(" ")}`
    : formattedParts.join(" ");

  return { valid: true, normalized };
}

/**
 * Calculates age strictly from date of birth (YYYY-MM-DD) as of referenceDate.
 * Also flags if the user will turn 18 within the next 6 months (17+ rule check).
 */
export function evaluateAgeFromDob(
  dobIso: string,
  referenceDate: Date = new Date()
): {
  validDate: boolean;
  years: number;
  turns18Within6Months: boolean;
  meets18: boolean;
  meets17With6MonthGrace: boolean;
  error?: string;
} {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobIso)) {
    return {
      validDate: false,
      years: 0,
      turns18Within6Months: false,
      meets18: false,
      meets17With6MonthGrace: false,
      error: "Please select a valid date of birth.",
    };
  }

  const [yStr, mStr, dStr] = dobIso.split("-");
  const birthYear = Number(yStr);
  const birthMonth = Number(mStr);
  const birthDay = Number(dStr);
  const dob = new Date(Date.UTC(birthYear, birthMonth - 1, birthDay));

  if (
    Number.isNaN(dob.getTime()) ||
    dob.getUTCFullYear() !== birthYear ||
    dob.getUTCMonth() !== birthMonth - 1 ||
    dob.getUTCDate() !== birthDay
  ) {
    return {
      validDate: false,
      years: 0,
      turns18Within6Months: false,
      meets18: false,
      meets17With6MonthGrace: false,
      error: "Please enter a real calendar date of birth.",
    };
  }

  const nowUtc = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate()
    )
  );

  if (dob > nowUtc) {
    return {
      validDate: false,
      years: 0,
      turns18Within6Months: false,
      meets18: false,
      meets17With6MonthGrace: false,
      error: "Date of birth cannot be in the future.",
    };
  }

  let years = nowUtc.getUTCFullYear() - birthYear;
  const hadBirthdayThisYear =
    nowUtc.getUTCMonth() > birthMonth - 1 ||
    (nowUtc.getUTCMonth() === birthMonth - 1 &&
      nowUtc.getUTCDate() >= birthDay);
  if (!hadBirthdayThisYear) {
    years -= 1;
  }

  const eighteenthBirthday = new Date(
    Date.UTC(birthYear + 18, birthMonth - 1, birthDay)
  );
  const sixMonthsFromNow = new Date(nowUtc);
  sixMonthsFromNow.setUTCMonth(sixMonthsFromNow.getUTCMonth() + 6);

  const turns18Within6Months =
    years === 17 && eighteenthBirthday <= sixMonthsFromNow;
  const meets18 = years >= 18;
  const meets17With6MonthGrace = meets18 || turns18Within6Months;

  return {
    validDate: true,
    years,
    turns18Within6Months,
    meets18,
    meets17With6MonthGrace,
  };
}