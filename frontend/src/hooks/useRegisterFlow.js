import { useState } from "react";
import { generateAccountKey } from "../crypto/accountKeyCrypto.js";
import { registerAccount } from "../services/accountsApi.js";

export default function useRegisterFlow() {
  const [displayName, setDisplayName] = useState("");
  const [accountKey, setAccountKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [account, setAccount] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  function prepareKey(event) {
    event.preventDefault();

    if (!displayName.trim()) {
      setNotice("Please enter a display name.");
      return;
    }

    try {
      setAccountKey(generateAccountKey());
      setConfirmed(false);
      setNotice("");
    } catch {
      setNotice("Could not generate an account key in this browser.");
    }
  }

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(accountKey);
      setNotice("Key copied. Store it somewhere safe.");
    } catch {
      setNotice("Copy failed. Reveal the key and copy it manually.");
    }
  }

  async function copyPublicKey() {
    try {
      await navigator.clipboard.writeText(account?.public_key || "");
      setNotice("Public key copied.");
    } catch {
      setNotice("Copy failed. Please copy the public key manually.");
    }
  }

  async function copyPrivateKey() {
    try {
      await navigator.clipboard.writeText(account?.private_key || "");
      setNotice("Private key copied.");
    } catch {
      setNotice("Copy failed. Please copy the private key manually.");
    }
  }

  async function createAccount() {
    if (!confirmed || busy) return;

    setBusy(true);
    setNotice("");

    try {
      const result = await registerAccount(displayName.trim(), accountKey);
      setAccount(result);
    } catch (error) {
      if (error instanceof TypeError) {
        setNotice(
          "Could not reach the backend. Keep your key: the request may not " +
            "have reached the server. Check that LockTalk is running, then retry.",
        );
      } else {
        setNotice(
          (error?.message || "Registration failed.") +
            " Keep your key. If you are not sure whether the account was " +
            "created, try logging in before retrying.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    setDisplayName("");
    setAccountKey("");
    setShowKey(false);
    setConfirmed(false);
    setAccount(null);
    setNotice("");
  }

  return {
    displayName,
    setDisplayName,
    accountKey,
    showKey,
    setShowKey,
    confirmed,
    setConfirmed,
    account,
    busy,
    notice,
    prepareKey,
    copyKey,
    copyPublicKey,
    copyPrivateKey,
    createAccount,
    startOver,
  };
}
