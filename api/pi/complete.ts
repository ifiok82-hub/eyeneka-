import { validateServerCatalogPayment } from "../_lib/productCatalog.js";

export default async function handler(req: any, res: any) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, piStatus: 405, error: "Method not allowed", details: "Method not allowed" });
  }

  const receivedAt = Date.now();

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const paymentId = typeof body.paymentId === "string" ? body.paymentId.trim() : "";
    const txid = typeof body.txid === "string" ? body.txid.trim() : "";
    const idPrefix = paymentId ? paymentId.slice(0, 8) : "NONE";

    const rawNetworkKey = process.env.PI_NETWORK_API_KEY?.trim() || "";
    const rawLegacyKey = process.env.PI_API_KEY?.trim() || "";
    const envVarUsed = rawNetworkKey ? "PI_NETWORK_API_KEY" : rawLegacyKey ? "PI_API_KEY" : "NONE";
    const apiKey = rawNetworkKey || rawLegacyKey;

    console.log("[EYENEKA /api/pi/complete] complete-received", {
      ts: receivedAt,
      paymentIdPrefix: idPrefix,
      hasTxid: Boolean(txid),
      envVarUsed,
    });

    if (!paymentId || !txid) {
      return res.status(400).json({
        ok: false,
        piStatus: 400,
        error: "Missing paymentId or txid",
        details: { error: "missing_params", error_message: "Missing paymentId or txid" },
      });
    }

    if (!apiKey) {
      return res.status(500).json({
        ok: false,
        piStatus: 500,
        error: "PI_NETWORK_API_KEY not set in Vercel",
        details: {
          error: "missing_api_key",
          error_message: "PI_NETWORK_API_KEY or PI_API_KEY is missing in Vercel Environment Variables",
        },
      });
    }

    const piRes = await fetch(`https://api.minepi.com/v2/payments/${encodeURIComponent(paymentId)}/complete`, {
      method: "POST",
      headers: {
        Authorization: `Key ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ txid }),
    });

    const rawText = await piRes.text();
    let data: unknown = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = rawText;
    }

    console.log("[EYENEKA /api/pi/complete] pi-response", {
      ts: Date.now(),
      elapsedMs: Date.now() - receivedAt,
      paymentIdPrefix: idPrefix,
      piStatus: piRes.status,
      envVarUsed,
      piBody: rawText.slice(0, 500),
    });

    if (!piRes.ok) {
      return res.status(piRes.status).json({
        ok: false,
        piStatus: piRes.status,
        error: `Pi complete failed: ${piRes.status}`,
        details: rawText && (!data || (typeof data === "object" && Object.keys(data as object).length === 0)) ? rawText : data,
      });
    }

    const dtoObj = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    const txObj = dtoObj.transaction as { txid?: unknown } | undefined;
    if (typeof txObj?.txid === "string" && txObj.txid.trim() && txObj.txid.trim() !== txid) {
      return res.status(400).json({
        ok: false,
        piStatus: 400,
        error: "Submitted txid does not match Pi Platform transaction txid.",
        details: { error: "txid_mismatch" },
      });
    }

    const catalogCheck = validateServerCatalogPayment(data);
    if (!catalogCheck.ok) {
      return res.status(400).json({
        ok: false,
        piStatus: 400,
        error: catalogCheck.error || "Product catalog validation failed.",
        details: catalogCheck.details ?? data,
      });
    }

    return res.status(200).json({
      ok: true,
      piStatus: piRes.status,
      grantIssued: true,
      productType: catalogCheck.productType,
      validatedAmountPi: catalogCheck.validatedAmountPi,
      data,
    });
  } catch (e: any) {
    const msg = e?.message || "Complete failed";
    console.error("[EYENEKA /api/pi/complete] exception", { ts: Date.now(), error: msg });
    return res.status(500).json({
      ok: false,
      piStatus: 500,
      error: msg,
      details: msg,
    });
  }
}
