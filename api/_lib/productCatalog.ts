export type CatalogProductType =
  | "test"
  | "test_payment"
  | "certificate"
  | "boost"
  | "circle"
  | "care"
  | "card"
  | "gig_escrow";

export const SERVER_PRODUCT_CATALOG = {
  test: { amountPi: 1.0, label: "Pi Testnet Payment" },
  test_payment: { amountPi: 1.0, label: "Pi Testnet Payment" },
  certificate: { defaultAmountPi: 0.3, minPi: 0.1, maxPi: 0.5, label: "Verified Certificate" },
  boost: { amountPi: 0.2, label: "Featured Gig Boost (24h)" },
  circle: { defaultLeaderAmountPi: 0.5, minCyclePi: 0.1, maxCyclePi: 500, label: "Savings Circle" },
  care: { amountPi: 0.5, label: "Verified Care Partner Listing" },
  card: { amountPi: 0.2, label: "Pioneer Card Renewal" },
  gig_escrow: { escrowFeeRate: 0.08, minGigPi: 0.2, maxGigPi: 500, label: "Smart Contract Gig Escrow" },
} as const;

function roundPi(val: number): number {
  return Number(val.toFixed(2));
}

function amountsMatch(a: number, b: number, tolerance = 0.01): boolean {
  return Math.abs(roundPi(a) - roundPi(b)) <= tolerance;
}

export interface CatalogValidationResult {
  ok: boolean;
  productType?: CatalogProductType;
  validatedAmountPi?: number;
  error?: string;
  details?: Record<string, unknown>;
}

/**
 * Validates the authoritative Pi Platform PaymentDTO (returned directly by api.minepi.com)
 * against the server-side product catalog. Never trusts client-submitted amount fields.
 */
export function validateServerCatalogPayment(
  piPaymentData: unknown
): CatalogValidationResult {
  if (!piPaymentData || typeof piPaymentData !== "object") {
    return {
      ok: false,
      error: "Missing Pi Platform payment payload for catalog validation.",
      details: { error: "invalid_payment_dto" },
    };
  }

  const dto = piPaymentData as Record<string, unknown>;

  if (typeof dto.direction === "string" && dto.direction !== "user_to_app") {
    return {
      ok: false,
      error: `Invalid payment direction (${dto.direction}). Expected user_to_app.`,
      details: { error: "invalid_direction", direction: dto.direction },
    };
  }

  const rawAmount =
    typeof dto.amount === "number" ? dto.amount : Number(dto.amount);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    return {
      ok: false,
      error: "Invalid Pi payment amount returned by Pi Platform.",
      details: { error: "invalid_amount", amount: dto.amount },
    };
  }
  const amount = roundPi(rawAmount);

  const metadata =
    dto.metadata && typeof dto.metadata === "object"
      ? (dto.metadata as Record<string, unknown>)
      : {};
  const rawType = typeof metadata.type === "string" ? metadata.type.trim() : "";
  const itemId = typeof metadata.itemId === "string" ? metadata.itemId.trim() : "";

  if (!rawType || !(rawType in SERVER_PRODUCT_CATALOG)) {
    return {
      ok: false,
      error: `Unsupported product type (${rawType || "missing"}).`,
      details: { error: "unsupported_product", type: rawType || null },
    };
  }

  const productType = rawType as CatalogProductType;

  switch (productType) {
    case "test":
    case "test_payment": {
      const expected = SERVER_PRODUCT_CATALOG.test_payment.amountPi;
      if (!amountsMatch(amount, expected, 0.001)) {
        return {
          ok: false,
          error: `Test payment must be ${expected.toFixed(2)} Pi (received ${amount.toFixed(2)} Pi).`,
          details: { error: "amount_mismatch", productType, expected, actual: amount },
        };
      }
      return { ok: true, productType, validatedAmountPi: expected };
    }

    case "boost": {
      const expected = SERVER_PRODUCT_CATALOG.boost.amountPi;
      if (!amountsMatch(amount, expected, 0.001)) {
        return {
          ok: false,
          error: `Featured boost must be ${expected.toFixed(2)} Pi (received ${amount.toFixed(2)} Pi).`,
          details: { error: "amount_mismatch", productType, expected, actual: amount },
        };
      }
      return { ok: true, productType, validatedAmountPi: expected };
    }

    case "card": {
      const expected = SERVER_PRODUCT_CATALOG.card.amountPi;
      if (!amountsMatch(amount, expected, 0.001)) {
        return {
          ok: false,
          error: `Card renewal must be ${expected.toFixed(2)} Pi (received ${amount.toFixed(2)} Pi).`,
          details: { error: "amount_mismatch", productType, expected, actual: amount },
        };
      }
      return { ok: true, productType, validatedAmountPi: expected };
    }

    case "care": {
      const expected = SERVER_PRODUCT_CATALOG.care.amountPi;
      if (!amountsMatch(amount, expected, 0.001)) {
        return {
          ok: false,
          error: `Care partner listing must be ${expected.toFixed(2)} Pi (received ${amount.toFixed(2)} Pi).`,
          details: { error: "amount_mismatch", productType, expected, actual: amount },
        };
      }
      return { ok: true, productType, validatedAmountPi: expected };
    }

    case "certificate": {
      const isBuiltinStarter =
        !itemId || (itemId.startsWith("official-") && !itemId.startsWith("official-l-"));
      if (isBuiltinStarter) {
        const expected = SERVER_PRODUCT_CATALOG.certificate.defaultAmountPi;
        if (!amountsMatch(amount, expected, 0.001)) {
          return {
            ok: false,
            error: `Official certificate fee must be ${expected.toFixed(2)} Pi (received ${amount.toFixed(2)} Pi).`,
            details: { error: "amount_mismatch", productType, expected, actual: amount },
          };
        }
        return { ok: true, productType, validatedAmountPi: expected };
      }
      if (
        amount < SERVER_PRODUCT_CATALOG.certificate.minPi ||
        amount > SERVER_PRODUCT_CATALOG.certificate.maxPi
      ) {
        return {
          ok: false,
          error: "Certificate fee must be between 0.10 and 0.50 Pi.",
          details: { error: "amount_out_of_range", productType, actual: amount },
        };
      }
      return { ok: true, productType, validatedAmountPi: amount };
    }

    case "circle": {
      if (!itemId || itemId === "circle-leader-monthly") {
        const expected = SERVER_PRODUCT_CATALOG.circle.defaultLeaderAmountPi;
        if (!amountsMatch(amount, expected, 0.001)) {
          return {
            ok: false,
            error: `Circle Leader subscription must be ${expected.toFixed(2)} Pi (received ${amount.toFixed(2)} Pi).`,
            details: { error: "amount_mismatch", productType, expected, actual: amount },
          };
        }
        return { ok: true, productType, validatedAmountPi: expected };
      }
      if (
        amount < SERVER_PRODUCT_CATALOG.circle.minCyclePi ||
        amount > SERVER_PRODUCT_CATALOG.circle.maxCyclePi
      ) {
        return {
          ok: false,
          error: "Circle contribution must be between 0.10 and 500.00 Pi.",
          details: { error: "amount_out_of_range", productType, actual: amount },
        };
      }
      return { ok: true, productType, validatedAmountPi: amount };
    }

    case "gig_escrow": {
      const rawGigPrice =
        typeof metadata.gigPricePi === "number"
          ? metadata.gigPricePi
          : Number(metadata.gigPricePi);
      if (Number.isFinite(rawGigPrice) && rawGigPrice > 0) {
        const gigPrice = roundPi(rawGigPrice);
        if (
          gigPrice < SERVER_PRODUCT_CATALOG.gig_escrow.minGigPi ||
          gigPrice > SERVER_PRODUCT_CATALOG.gig_escrow.maxGigPi
        ) {
          return {
            ok: false,
            error: "Gig base price must be between 0.20 and 500.00 Pi.",
            details: { error: "amount_out_of_range", productType, gigPrice },
          };
        }
        const expectedEscrow = roundPi(
          gigPrice + roundPi(gigPrice * SERVER_PRODUCT_CATALOG.gig_escrow.escrowFeeRate)
        );
        if (!amountsMatch(amount, expectedEscrow, 0.01)) {
          return {
            ok: false,
            error: `Gig escrow total must equal gig price + 8% escrow (${expectedEscrow.toFixed(2)} Pi, received ${amount.toFixed(2)} Pi).`,
            details: {
              error: "amount_mismatch",
              productType,
              gigPrice,
              expected: expectedEscrow,
              actual: amount,
            },
          };
        }
        return { ok: true, productType, validatedAmountPi: expectedEscrow };
      }

      const minTotal = roundPi(
        SERVER_PRODUCT_CATALOG.gig_escrow.minGigPi *
          (1 + SERVER_PRODUCT_CATALOG.gig_escrow.escrowFeeRate)
      );
      const maxTotal = roundPi(
        SERVER_PRODUCT_CATALOG.gig_escrow.maxGigPi *
          (1 + SERVER_PRODUCT_CATALOG.gig_escrow.escrowFeeRate)
      );
      if (amount < minTotal || amount > maxTotal) {
        return {
          ok: false,
          error: `Gig escrow amount must be between ${minTotal.toFixed(2)} and ${maxTotal.toFixed(2)} Pi.`,
          details: { error: "amount_out_of_range", productType, actual: amount },
        };
      }
      return { ok: true, productType, validatedAmountPi: amount };
    }
  }
}
