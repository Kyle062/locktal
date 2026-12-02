import { Copy, Eye, EyeOff, KeyRound } from "lucide-react";
import Icon from "../../components/Icon.jsx";

export default function ProfileKeysCard({
  publicKey,
  privateKey,
  keyError,
  copyNote,
  hasPublicKey,
  onCopyPublic,
  onCopyPrivate,
  onTogglePrivate,
}) {
  return (
    <section className="profile-keys-card">
      <div className="section-header">
        <span className="section-icon">
          <Icon icon={KeyRound} size={18} />
        </span>
        <h3>Your keys</h3>
      </div>
      <div className="profile-keys">
        <div className="key-card">
          <div className="key-card-head">
            <span className="key-badge public">Public key</span>
            <small>Share openly</small>
          </div>
          <p className="user-search-note">
            People use this public key to find your profile and send a message request.
          </p>
          <input
            id="settings-public-key"
            value={publicKey || (keyError ? "Unavailable" : "Loading...")}
            readOnly
            spellCheck={false}
            aria-label="Public key"
          />
          <button
            type="button"
            disabled={!hasPublicKey}
            onClick={onCopyPublic}
          >
            <Icon icon={Copy} size={15} /> Copy public key
          </button>
        </div>

        <div className="key-card">
          <div className="key-card-head">
            <span className="key-badge private">Private key</span>
            <small>Keep this account key private</small>
          </div>
          <p className="user-search-note">
            This account key is for signing in. Confirm your account key to see it.
          </p>
          <input
            id="settings-private-key"
            value={privateKey || "Hidden"}
            readOnly
            spellCheck={false}
            aria-label="Private key"
          />
          <div className="button-row">
            <button
              type="button"
              className="secondary"
              onClick={onTogglePrivate}
            >
              <Icon icon={privateKey ? EyeOff : Eye} size={15} />
              {privateKey ? "Hide private key" : "Show private key"}
            </button>
            {privateKey && (
              <button type="button" onClick={onCopyPrivate}>
                <Icon icon={Copy} size={15} /> Copy private key
              </button>
            )}
          </div>
        </div>
      </div>

      {keyError && (
        <p className="registration-notice" role="alert">
          {keyError}
        </p>
      )}
      {copyNote && <p role="status">{copyNote}</p>}
    </section>
  );
}
