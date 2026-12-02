import { useState } from "react";
import {
  ACCOUNT_KEY_ALGORITHM_LABEL,
  MAX_ACCOUNT_KEY_LENGTH,
  MIN_ACCOUNT_KEY_LENGTH,
  deriveAccountKeyForSubmission,
  generateUniqueAccountKey,
  getAccountKeySessionStats,
  isAccountKeyUniqueInSession,
} from "../crypto/accountKeyCrypto.js";
import { validateAccountKey } from "../logic/keyValidation.js";
import { registerAccount } from "../services/accountsApi.js";

export default function useRegisterFlow() {
  const [displayName, setDisplayName] = useState("");
  const [accountKey, setAccountKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [account, setAccount] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [generatedKeyStats, setGeneratedKeyStats] = useState({
    unique: true,
    collisions: 0,
  });

  const keyValidation = accountKey ? validateAccountKey(accountKey) : null;
  const keyUnique = accountKey ? isAccountKeyUniqueInSession(accountKey) : true;
  const sessionStats = getAccountKeySessionStats();

  function prepareKey(event) {
    event.preventDefault();

    if (!displayName.trim()) {
      setNotice("Please enter a display name.");
      return;
    }

    try {
      const generated = generateUniqueAccountKey();
      const stats = getAccountKeySessionStats();

      setAccountKey(generated);
      setGeneratedKeyStats({ unique: true, collisions: stats.collisionCount });
      setConfirmed(false);
      setNotice("");
    } catch (error) {
      setNotice(
        error?.message || "Could not generate an account key in this browser.",
      );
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

    const validation = validateAccountKey(accountKey);

    if (!validation.valid) {
      setNotice(validation.message);
      return;
    }

    if (!isAccountKeyUniqueInSession(accountKey)) {
      setNotice(
        "This key was already generated in this session. Generate a new key.",
      );
      return;
    }

    setBusy(true);
    setNotice("");

    try {
      // Stretch the saved key in the browser before sending it. The backend
      // only ever sees the derived 64-character lowercase hex value.
      const submittedKey = await deriveAccountKeyForSubmission(accountKey);
      const result = await registerAccount(displayName.trim(), submittedKey);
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
    setGeneratedKeyStats({ unique: true, collisions: 0 });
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
    keyValidation,
    keyUnique: keyUnique && generatedKeyStats.unique,
    keyStats: sessionStats,
    algorithmLabel: ACCOUNT_KEY_ALGORITHM_LABEL,
    minKeyLength: MIN_ACCOUNT_KEY_LENGTH,
    maxKeyLength: MAX_ACCOUNT_KEY_LENGTH,
    prepareKey,
    copyKey,
    copyPublicKey,
    copyPrivateKey,
    createAccount,
    startOver,
  };
}
