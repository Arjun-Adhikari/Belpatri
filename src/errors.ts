/**
 * Central error catalog. Status codes and messages live here only, so a code and
 * its HTTP status can never drift apart.
 */
export const ERROR_CATALOG = {
  INVALID_PRICE: {
    status: 400,
    message: "price must be a non-negative number with at most 2 decimals",
  },
  INVALID_QUANTITY: {
    status: 400,
    message: "quantityAvailable must be non-negative with at most 3 decimals",
  },
  INVALID_PRODUCT_NAME: {
    status: 400,
    message: "Product name must contain at least one letter or digit",
  },
  INVALID_FILTER: {
    status: 400,
    message: "sellerType and userId must be provided together",
  },
  INVALID_SCOPE: {
    status: 400,
    message: "Product listing requires scope 'all' or scope 'seller'",
  },
  REJECTION_REASON_REQUIRED: {
    status: 400,
    message: "A rejection reason is required",
  },
  SELLER_NOT_VERIFIED: {
    status: 403,
    message: "Only verified sellers can publish products",
  },
  UNAUTHENTICATED: {
    status: 401,
    message: "Authentication required",
  },
  ACCOUNT_DELETED: {
    status: 403,
    message: "This account has been deleted",
  },
  WEBHOOK_SIGNATURE_INVALID: {
    status: 400,
    message: "Webhook signature verification failed",
  },
  NOT_ADMIN: {
    status: 403,
    message: "Admin privileges required",
  },
  USER_NOT_FOUND: {
    status: 404,
    message: "User does not exist",
  },
  SELLER_PROFILE_NOT_FOUND: {
    status: 404,
    message: "Seller profile not found for this user",
  },
  PROFILE_NOT_FOUND: {
    status: 404,
    message: "Profile does not exist",
  },
  PRODUCT_INSERT_FAILED: {
    status: 500,
    message: "Product could not be created",
  },
  PRODUCT_NOT_FOUND: {
    status: 404,
    message: "Product not found",
  },
  INVALID_PRODUCT_INPUT: {
    status: 400,
    message: "Product input is invalid",
  },
  INVALID_BATCH: {
    status: 400,
    message: "Batch must contain between 1 and 50 items",
  },
  INVALID_OWNER: {
    status: 400,
    message: "A verified store or farmer is required for this market",
  },
  INVALID_LISTING_QUERY: {
    status: 400,
    message: "Listing query parameters are invalid",
  },
  STORE_NOT_FOUND: {
    status: 404,
    message: "Store not found",
  },
} as const satisfies Record<string, { status: number; message: string }>;

export type ErrorCode = keyof typeof ERROR_CATALOG;

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;

  constructor(code: ErrorCode, detail?: string) {
    const definition = ERROR_CATALOG[code];
    super(detail ?? definition.message);
    this.name = "AppError";
    this.status = definition.status;
    this.code = code;
  }
}

export type PgErrorResponse = {
  status: number;
  code: string;
  message: string;
};

const PG_ERROR_RESPONSES = {
  "23505": { status: 409, code: "UNIQUE_VIOLATION", message: "Resource already exists" },
  "23503": { status: 409, code: "FK_VIOLATION", message: "Related resource does not exist" },
  "23514": { status: 422, code: "CHECK_VIOLATION", message: "Request violates a data constraint" },
  "22P02": { status: 400, code: "INVALID_INPUT_SYNTAX", message: "Malformed value for a field" },
} as const satisfies Record<string, PgErrorResponse>;

/**
 * Walks the `cause` chain because drizzle wraps driver errors in `DrizzleQueryError`.
 */
export function pgErrorCode(err: unknown): string | undefined {
  let current: unknown = err;
  while (typeof current === "object" && current !== null) {
    if ("code" in current && typeof (current as { code?: unknown }).code === "string") {
      return (current as { code: string }).code;
    }
    current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return undefined;
}

export function pgErrorResponse(err: unknown): PgErrorResponse | undefined {
  const code = pgErrorCode(err);
  if (code === undefined) {
    return undefined;
  }
  return PG_ERROR_RESPONSES[code as keyof typeof PG_ERROR_RESPONSES];
}
