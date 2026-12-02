import {
  Cpu,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  LoaderCircle,
  LogIn,
  MonitorSmartphone,
} from "lucide-react";
import useLoginFlow from "../hooks/useLoginFlow.js";
import Icon from "../components/Icon.jsx";
import "../styles/registration.css";

export default function LoginPage({ onLogin }) {
  const {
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
    keyLength,
    algorithmLabel,
    minKeyLength,
    maxKeyLength,
    handleSubmit,
    handleRegisterDevice,
    cancelPending,
  } = useLoginFlow({ onLogin });

  if (pendingLogin) {
    return (
      <main className="content">
        <div className="welcome-card">
          <span className="badge">
            <Icon icon={MonitorSmartphone} size={14} /> Device setup
          </span>
          <h2>Name this device</h2>
          <p>
            LockTalk registers each browser separately. Choose a name you’ll
            recognize, like “My laptop”.
          </p>

          <form className="registration-form" onSubmit={handleRegisterDevice}>
            <div className="form-field">
              <label htmlFor="pending-user-id">Account ID</label>
              <input
                id="pending-user-id"
                value={pendingLogin.userId}
                readOnly
              />
            </div>

            <div className="form-field">
              <label htmlFor="pending-device-name">Device name</label>
              <input
                id="pending-device-name"
                value={deviceName}
                onChange={(event) => setDeviceName(event.target.value)}
                maxLength={100}
                autoComplete="off"
                placeholder="e.g. My laptop"
                required
              />
            </div>

            <div className="button-row">
              <button type="submit" disabled={busy}>
                {busy ? (
                  <>
                    <Icon icon={LoaderCircle} size={16} className="spin" />{" "}
                    Registering...
                  </>
                ) : (
                  <>
                    <Icon icon={MonitorSmartphone} size={16} /> Register device
                  </>
                )}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={cancelPending}
                disabled={busy}
              >
                Cancel
              </button>
            </div>
          </form>

          {message && (
            <p className="registration-notice" role="status">
              {message}
            </p>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="content">
      <div className="welcome-card">
        <span className="badge">
          <Icon icon={KeyRound} size={14} /> Secure sign-in
        </span>
        <h2>Welcome back</h2>
        <p>Sign in with your display name and your account key.</p>

        <form className="registration-form" onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="login-display-name">Display name</label>
            <input
              id="login-display-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={100}
              autoComplete="off"
              placeholder="Your display name"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="login-account-key">Account key</label>
            <div className="login-key-field">
              <input
                id="login-account-key"
                type={showKey ? "text" : "password"}
                value={accountKey}
                onChange={(event) => setAccountKey(event.target.value)}
                autoComplete="off"
                placeholder="Enter your account key"
                minLength={minKeyLength}
                maxLength={maxKeyLength}
                spellCheck={false}
                required
              />
              <button
                type="button"
                className="login-key-toggle"
                onClick={() => setShowKey((current) => !current)}
                aria-pressed={showKey}
                aria-label={showKey ? "Hide account key" : "Reveal account key"}
              >
                <Icon icon={showKey ? EyeOff : Eye} size={16} />
                {showKey ? "Hide" : "Reveal"}
              </button>
            </div>

            <div className="key-meta" aria-live="polite">
              <span
                className={`key-meta-item ${
                  keyValidation.valid ? "ok" : "muted"
                }`}
              >
                <Icon icon={Hash} size={14} />
                {keyLength} / {maxKeyLength} chars
              </span>
              <span className="key-meta-item muted">
                Min {minKeyLength} / Max {maxKeyLength}
              </span>
              <span className="key-meta-item algorithm">
                <Icon icon={Cpu} size={14} />
                {algorithmLabel}
              </span>
            </div>

            {accountKey && !keyValidation.valid && (
              <p className="key-meta-note warn" role="alert">
                {keyValidation.message}
              </p>
            )}
          </div>

          <button type="submit" disabled={busy}>
            {busy ? (
              <>
                <Icon icon={LoaderCircle} size={16} className="spin" /> Logging
                in...
              </>
            ) : (
              <>
                <Icon icon={LogIn} size={16} /> Login
              </>
            )}
          </button>
        </form>

        {message && (
          <p className="registration-notice" role="status">
            {message}
          </p>
        )}
      </div>
    </main>
  );
}
