import { useEffect, useState } from "react";
import { getAccountKeys, revealPrivateKey } from "./profileApi.js";

export default function useProfileSection({ sessionToken }) {
  const [publicKey, setPublicKey] = useState("");
  const [privateKey, setPrivateKey] = useState("");
  const [keyError, setKeyError] = useState("");
  const [copyNote, setCopyNote] = useState("");
  const [keyDialogOpen, setKeyDialogOpen] = useState(false);
  const [keyDialogBusy, setKeyDialogBusy] = useState(false);
  const [keyDialogError, setKeyDialogError] = useState("");

  useEffect(() => {
    let cancelled = false;

    getAccountKeys(sessionToken)
      .then((result) => {
        if (!cancelled) setPublicKey(result.public_key || "");
      })
      .catch((error) => {
        if (!cancelled) {
          setKeyError(error.message || "Could not load your public key.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  async function copyValue(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyNote(`${label} copied.`);
    } catch {
      setCopyNote("Copy failed. Please copy it manually.");
    }
  }

  async function unlockPrivateKey(accountKey) {
    if (keyDialogBusy) return;

    setKeyDialogBusy(true);
    setKeyDialogError("");

    try {
      const result = await revealPrivateKey(sessionToken, accountKey);
      setPrivateKey(result.private_key || "");
      setKeyDialogOpen(false);
    } catch (error) {
      setKeyDialogError(error.message || "Could not unlock the private key.");
    } finally {
      setKeyDialogBusy(false);
    }
  }

  function togglePrivateKey() {
    if (privateKey) {
      setPrivateKey("");
      return;
    }

    setKeyDialogError("");
    setKeyDialogOpen(true);
  }

  return {
    publicKey,
    privateKey,
    keyError,
    copyNote,
    keyDialogOpen,
    keyDialogBusy,
    keyDialogError,
    hasPublicKey: Boolean(publicKey),
    copyValue,
    unlockPrivateKey,
    togglePrivateKey,
    closeKeyDialog: () => {
      if (!keyDialogBusy) setKeyDialogOpen(false);
    },
  };
}
