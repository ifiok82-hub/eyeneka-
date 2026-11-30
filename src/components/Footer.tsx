import React, { useState } from "react";
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, RotateCcw, ShieldCheck } from "lucide-react";
import {
  PI_CANCELLED_MESSAGE,
  PI_FRESH_PAYMENT_404_MESSAGE,
  PI_POPUP_TIMEOUT_MESSAGE,
  PI_SDK_NOT_FOUND_MESSAGE,
  PiPaymentCancelledError,
  PiPaymentReceipt,
  authenticateWithPiSdk,
  clearStoredPaymentId,
  getLastInitError,
  initPiSdk,
  isPiBrowserAvailable,
  isPiConnectedSession,
  payUserToApp,
} from "../lib/piSdk";

interface FooterProps {
  piConnected?: boolean;
  onEnsureConnected?: (options?: { fresh?: boolean }) => Promise<{ connected: boolean; error?: string }>;
  onTestPaymentComplete?: (receipt: PiPaymentReceipt) => void;
}

export const Footer: React.FC<FooterProps> = ({
  piConnected = false,
  onEnsureConnected,
  onTestPaymentComplete,
}) => {
  const [status, setStatus] = useState<
    "idle" | "connecting" | "waiting" | "success" | "cancelled" | "error"
  >("idle");
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [helperNotice, setHelperNotice] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PiPaymentReceipt | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isAuthenticated = Boolean(piConnected && isPiConnectedSession());
  const isBusy = isAuthenticating || status === "connecting" || status === "waiting";

  const runConnectPiFirst = async (fresh = false) => {
    setErrorMsg(null);
    setHelperNotice(null);
    if (!isPiBrowserAvailable()) {
      setErrorMsg(PI_SDK_NOT_FOUND_MESSAGE);
      setStatus("error");
      return;
    }

    const sdkReady = await initPiSdk();
    if (!sdkReady) {
      setErrorMsg(getLastInitError() || PI_SDK_NOT_FOUND_MESSAGE);
      setStatus("error");
      return;
    }

    setIsAuthenticating(true);
    setStatus("connecting");
    try {
      const authRes = onEnsureConnected
        ? await onEnsureConnected({ fresh })
        : await (fresh ? authenticateWithPiSdk({ fresh: true }) : authenticateWithPiSdk()).then(
            (res) => ({
              connected: res.success,
              error: res.error,
            })
          );

      if (authRes.connected) {
        setStatus("idle");
        setHelperNotice("Connected! Tap Pi Testnet Payment to open Pi Wallet.");
      } else {
        setErrorMsg(authRes.error || PI_POPUP_TIMEOUT_MESSAGE);
        setStatus("error");
      }
    } catch (err: unknown) {
      const realError = err instanceof Error && err.message ? err.message : PI_POPUP_TIMEOUT_MESSAGE;
      setErrorMsg(realError);
      setStatus("error");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleRetryConnect = async () => {
    await runConnectPiFirst(true);
  };

  const handleTestPayment = async () => {
    // Clear old paymentId from state and localStorage FIRST
    clearStoredPaymentId();
    setErrorMsg(null);
    setHelperNotice(null);
    setReceipt(null);

    if (isAuthenticating) {
      return;
    }

    // Check ONLY: (1) window.Pi exists, (2) Pi.init(2.0) succeeded, (3) Pi.authenticate(["username","payments"])
    if (!isPiBrowserAvailable()) {
      setErrorMsg(PI_SDK_NOT_FOUND_MESSAGE);
      setStatus("error");
      return;
    }

    const sdkReady = await initPiSdk();
    if (!sdkReady) {
      setErrorMsg(getLastInitError() || PI_SDK_NOT_FOUND_MESSAGE);
      setStatus("error");
      return;
    }

    // Split flow: MUST NOT call Pi.createPayment if not already authenticated.
    // Force Popup 1 (Pi.authenticate) first and wait for @username before allowing Popup 2 (Wallet).
    if (!isAuthenticated) {
      await runConnectPiFirst(false);
      return;
    }

    setStatus("waiting");
    try {
      const result = await payUserToApp((sdkStatus) => {
        if (sdkStatus.toLowerCase().includes("connecting")) {
          setStatus("connecting");
        } else {
          setStatus("waiting");
        }
      });
      setReceipt(result);
      setStatus("success");
      if (result.grantIssued) {
        onTestPaymentComplete?.(result);
      }
    } catch (err: unknown) {
      clearStoredPaymentId();
      if (err instanceof PiPaymentCancelledError) {
        setStatus("cancelled");
        return;
      }
      const realError =
        err instanceof Error && err.message
          ? err.message
          : typeof err === "string"
          ? err
          : "Unknown Pi SDK error";
      if (realError.includes("404") || realError.includes("No payment found")) {
        setReceipt(null);
        setErrorMsg(PI_FRESH_PAYMENT_404_MESSAGE);
      } else {
        setErrorMsg(realError);
      }
      setStatus("error");
    }
  };

  const formatErrorBanner = (msg: string) => {
    if (
      msg === PI_FRESH_PAYMENT_404_MESSAGE ||
      msg.includes("404") ||
      msg.includes("No payment found")
    ) {
      return PI_FRESH_PAYMENT_404_MESSAGE;
    }
    if (
      msg === PI_SDK_NOT_FOUND_MESSAGE ||
      msg === PI_POPUP_TIMEOUT_MESSAGE ||
      msg.startsWith("Pi popup did not appear.") ||
      msg.startsWith("Pi login timed out.") ||
      msg.startsWith("Pi.init") ||
      msg.startsWith("Open via Pi")
    ) {
      return msg;
    }
    if (msg.startsWith("Pi approve failed") || msg.startsWith("Pi complete failed")) {
      return msg;
    }
    return `Pi payment failed: ${msg}`;
  };

  return (
    <footer className="border-t border-white/10 bg-[#050507] text-slate-300 py-8 mb-16 md:mb-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col items-center text-center gap-4">
        <div className="space-y-1">
          <p className="font-display text-lg font-extrabold tracking-tight text-white">
            EYENEKA
          </p>
          <p className="text-xs font-medium text-[#FFC800]">
            Learn. Work. Earn. Care. Together.
          </p>
        </div>

        <div className="w-full max-w-md flex flex-col items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={handleTestPayment}
            className={`min-h-[48px] w-full sm:w-auto px-5 py-3 rounded-xl text-xs sm:text-sm font-bold transition-colors inline-flex items-center justify-center gap-2 shadow-lg disabled:opacity-70 ${
              status === "success"
                ? "bg-[#16A34A] text-white"
                : status === "error"
                ? "bg-red-600 text-white hover:bg-red-700"
                : status === "cancelled"
                ? "bg-slate-700 text-white hover:bg-slate-600"
                : "bg-[#FFC800] text-[#050507] hover:bg-[#eab800]"
            }`}
          >
            {isAuthenticating || status === "connecting" ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Connecting...</span>
              </>
            ) : status === "waiting" ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Waiting for Pi Wallet...</span>
              </>
            ) : status === "success" && receipt ? (
              <>
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="break-all">
                  Test Payment Complete - {receipt.paymentId} txid: {receipt.txHash}
                </span>
              </>
            ) : status === "cancelled" ? (
              <>
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{PI_CANCELLED_MESSAGE}</span>
              </>
            ) : status === "error" && errorMsg ? (
              <>
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="break-words text-left">{formatErrorBanner(errorMsg)}</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Pi Testnet Payment - 1 Pi - TEST ONLY</span>
              </>
            )}
          </button>

          {!isAuthenticated && !isAuthenticating && status !== "error" && (
            <p className="text-xs font-semibold text-[#FFC800]">
              Tap Connect Pi first
            </p>
          )}

          {status === "error" && !isAuthenticated && isPiBrowserAvailable() && (
            <button
              type="button"
              onClick={handleRetryConnect}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#FFC800]/60 bg-[#FFC800]/10 text-[#FFC800] text-xs font-bold hover:bg-[#FFC800]/20 inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Retry Connect Pi</span>
            </button>
          )}

          {helperNotice && (
            <p className="text-xs font-semibold text-[#FFC800]">
              {helperNotice}
            </p>
          )}

          {status === "success" && receipt?.txHash && (
            <a
              href={`https://blockexplorer.minepi.com/testnet/tx/${receipt.txHash}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#FFC800] hover:underline"
            >
              <span>Verify TX on Pi Blockexplorer</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          <p className="text-[11px] text-slate-400">
            Pi Testnet • No real Pi • For testing only
          </p>
        </div>

        <div className="w-full pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
          <p>Decentralized · Smart Contract Escrow · User Owns Data</p>
          <p>Operator: EYENEKA · Global · Borderless · Pi Coin Only</p>
        </div>
      </div>
    </footer>
  );
};
