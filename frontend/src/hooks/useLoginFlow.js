import { useState } from "react";
import {
  ACCOUNT_KEY_ALGORITHM_LABEL,
  MAX_ACCOUNT_KEY_LENGTH,
  MIN_ACCOUNT_KEY_LENGTH,
  deriveAccountKeyForSubmission,
} from "../crypto/accountKeyCrypto.js";
import {
  isFullLengthAccountKey,
  validateAccountKey,
} from "../logic/keyValidation.js";
import {
  DeviceApiError,
  login,
  loginReturningDevice,
  registerNewDevice,
} from "../services/accountsApi.js";
import { deviceCryptoAvailable } from "../crypto/deviceCrypto.js";
import { getDevice } from "../storage/deviceStorage.js";

function describeError(error) {
  if (error instanceof DeviceApiError) return error.message;
  if (error instanceof TypeError) {
    return "Could not reach the backend. Is LockTalk running?";
  }
  return error?.message || "Could not log in. Please try again.";
}

export default function useLoginFlow({ onLogin }) {
  const [displayName, setDisplayName] = useState("");
  const [accountKey, setAccountKey] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [pendingLogin, setPendingLogin] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const keyValidation = accountKey
    ? validateAccountKey(accountKey)
    : { valid: false, length: 0, message: "" };

  async function finishAsNewDevice(ticket, id, name) {
    const result = await registerNewDevice(ticket, name, id);
    onLogin(result);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;

    const validation = validateAccountKey(accountKey);

    if (!validation.valid) {
      setMessage(validation.message);
      return;
    }

    if (!deviceCryptoAvailable()) {
      setMessage(
        "This browser context cannot create device keys. Use localhost or HTTPS.",
      );
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      const rawKey = validation.normalized;

      // Stretch in the browser before the existing login endpoint sees it.
      // The backend receives only the derived 64-character hex value.
      const derivedKey = await deriveAccountKeyForSubmission(rawKey);

      let account;

      try {
        account = await login(displayName.trim(), derivedKey);
      } catch (error) {
        // Accounts created before client-side stretching used the raw key.
        // Retry the raw value only for a full-length key that got a real 401.
        if (error?.status === 401 && isFullLengthAccountKey(rawKey)) {
          account = await login(displayName.trim(), rawKey);
        } else {
          throw error;
        }
      }

      setAccountKey("");

      // The backend returns the public ID after checking the credentials.
      const id = account.user_id;
      const ticket = account.login_ticket;
      const device = await getDevice(id);

      if (device) {
        try {
          const result = await loginReturningDevice(ticket, device);
          onLogin(result);
          return;
        } catch (error) {
          if (error instanceof DeviceApiError && error.status === 404) {
            setPendingLogin({ ticket, userId: id });
            setMessage(
              "This browser's earlier device registration was revoked or not " +
                "found. Enter a name to register it as a new device.",
            );
            return;
          }
          throw error;
        }
      }

      setPendingLogin({ ticket, userId: id });
      setMessage("Enter a name for this device to finish logging in.");
    } catch (error) {
      setMessage(describeError(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterDevice(event) {
    event.preventDefault();
    if (busy || !pendingLogin) return;

    const name = deviceName.trim();
    if (!name) {
      setMessage("Please enter a device name.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      await finishAsNewDevice(pendingLogin.ticket, pendingLogin.userId, name);
    } catch (error) {
      if (error instanceof DeviceApiError && error.status === 401) {
        setPendingLogin(null);
        setMessage(
          "Login attempt expired. Please enter your account key again.",
        );
      } else {
        setMessage(describeError(error));
      }
    } finally {
      setBusy(false);
    }
  }

  function cancelPending() {
    setPendingLogin(null);
    setMessage("");
  }

  return {
    displayName,
    setDisplayName,
    accountKey,
    setAccountKey,
    deviceName,
    setDeviceName,
    showKey,
    setShowKey,
    pendingLogin,
    busy,
    message,
    keyValidation,
    keyLength: keyValidation.length,
    algorithmLabel: ACCOUNT_KEY_ALGORITHM_LABEL,
    minKeyLength: MIN_ACCOUNT_KEY_LENGTH,
    maxKeyLength: MAX_ACCOUNT_KEY_LENGTH,
    handleSubmit,
    handleRegisterDevice,
    cancelPending,
  };
}
