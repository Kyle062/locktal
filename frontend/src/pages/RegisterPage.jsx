import { AlertTriangle, CheckCircle2, Copy, Cpu, Eye, EyeOff, Hash, KeyRound, LoaderCircle, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import useRegisterFlow from "../hooks/useRegisterFlow.js";
import Icon from "../components/Icon.jsx";
import "../styles/registration.css";

export default function RegisterPage({ onGoToLogin }) {
  const {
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
    keyUnique,
    keyStats,
    algorithmLabel,
    minKeyLength,
    maxKeyLength,
    prepareKey,
    copyKey,
    copyPublicKey,
    copyPrivateKey,
    createAccount,
    startOver,
  } = useRegisterFlow();

  return (
    <main className="content">
      <div className="welcome-card">
        <span className="badge"><Icon icon={UserPlus} size={14} /> Create account</span>
        <h2>Create your account</h2>
        <p>
          Choose a display name, then save the account key that protects your
          account. Creating the account generates a public key you can share
          openly and a private key you share only with people you trust.
        </p>

        {!accountKey && !account && (
          <form onSubmit={prepareKey} className="registration-form">
            <div className="form-field">
              <label htmlFor="display-name">Display name</label>
              <input
                id="display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                maxLength={100}
                placeholder="How others will see you"
                required
              />
            </div>
            <button type="submit"><Icon icon={KeyRound} size={16} /> Generate account key</button>
          </form>
        )}

        {accountKey && !account && (
          <section className="registration-form">
            <h3>Save your account key</h3>
            <p className="warning">
              <Icon icon={AlertTriangle} size={16} />
              <span>This key cannot be recovered. Anyone who has it may access your account.</span>
            </p>

            <div className="form-field">
              <label htmlFor="account-key">Account key</label>
              <div className="login-key-field">
                <input
                  id="account-key"
                  type={showKey ? "text" : "password"}
                  value={accountKey}
                  readOnly
                  autoComplete="off"
                  minLength={minKeyLength}
                  maxLength={maxKeyLength}
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="login-key-toggle"
                  onClick={() => setShowKey(!showKey)}
                  aria-pressed={showKey}
                >
                  <Icon icon={showKey ? EyeOff : Eye} size={16} /> {showKey ? "Hide" : "Reveal"}
                </button>
              </div>
            </div>

            <div className="key-meta" aria-live="polite">
              <span
                className={`key-meta-item ${
                  keyValidation?.valid ? "ok" : "warn"
                }`}
              >
                <Icon icon={Hash} size={14} />
                {keyValidation?.length || 0} / {maxKeyLength} chars
              </span>
              <span className="key-meta-item muted">
                Min {minKeyLength} / Max {maxKeyLength}
              </span>
              <span
                className={`key-meta-item ${keyUnique ? "ok" : "warn"}`}
                title={
                  keyStats.collisionCount > 0
                    ? `${keyStats.collisionCount} duplicate generation attempts were replaced`
                    : "CSPRNG uniqueness check passed in this session"
                }
              >
                <Icon icon={ShieldCheck} size={14} />
                {keyUnique
                  ? "Unique in this session"
                  : "Duplicate generated key"}
              </span>
              <span className="key-meta-item algorithm">
                <Icon icon={Cpu} size={14} />
                {algorithmLabel}
              </span>
            </div>

            <p className="key-meta-note">
              LockTalk stretches this key in your browser with
              PBKDF2-HMAC-SHA256 before creating the account. Keep the
              64-character key above. You will enter that same key to log in.
            </p>

            <div className="button-row">
              <button type="button" className="secondary" onClick={copyKey}>
                <Icon icon={Copy} size={16} /> Copy key
              </button>
              <button type="button" className="secondary" onClick={startOver} disabled={busy}>
                Start over
              </button>
            </div>

            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              I have saved my account key somewhere safe.
            </label>

            <button
              type="button"
              onClick={createAccount}
              disabled={
                !confirmed ||
                busy ||
                !keyValidation?.valid ||
                !keyUnique
              }
            >
              {busy ? <><Icon icon={LoaderCircle} size={16} className="spin" /> Creating account...</> : <><Icon icon={UserPlus} size={16} /> Create account</>}
            </button>
          </section>
        )}

        {account && (
          <section className="registration-form">
            <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Icon icon={CheckCircle2} size={18} style={{ color: "var(--color-accent, #16a34a)" }} />
              Account created
            </h3>

            <div className="key-pair">
              <div className="key-card">
                <div className="key-card-head">
                  <span className="key-badge public">Public key</span>
                  <small>Share openly</small>
                </div>
                <p className="user-search-note">
                  People use this to look up your profile and send a connection
                  request.
                </p>
                <input
                  id="public-key"
                  value={account.public_key || ""}
                  readOnly
                  spellCheck={false}
                  aria-label="Public key"
                />
                <button type="button" className="secondary" onClick={copyPublicKey}>
                  <Icon icon={Copy} size={16} /> Copy public key
                </button>
              </div>

              <div className="key-card">
                <div className="key-card-head">
                  <span className="key-badge private">Private key</span>
                  <small>Share only with people you trust</small>
                </div>
                <p className="user-search-note">
                  They enter this key to start a chat with you or reopen chat
                  history. You can reveal it again later in your profile.
                </p>
                <input
                  id="private-key"
                  value={account.private_key || ""}
                  readOnly
                  spellCheck={false}
                  aria-label="Private key"
                />
                <button type="button" className="secondary" onClick={copyPrivateKey}>
                  <Icon icon={Copy} size={16} /> Copy private key
                </button>
              </div>
            </div>

            <p className="warning">
              Your account key is the only way to sign in. Keep it somewhere safe.
            </p>
            <div className="button-row">
              {onGoToLogin && (
                <button type="button" onClick={onGoToLogin}>
                  <Icon icon={LogIn} size={16} /> Continue to login
                </button>
              )}
              <button type="button" className={onGoToLogin ? "secondary" : ""} onClick={startOver}>
                Register another
              </button>
            </div>
          </section>
        )}

        {notice && (
          <p className="registration-notice" role="status">
            {notice}
          </p>
        )}
      </div>
    </main>
  );
}