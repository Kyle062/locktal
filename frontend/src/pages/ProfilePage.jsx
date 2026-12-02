import { LogOut, Moon, Sun } from "lucide-react";
import DeviceManager from "../features/profile/DeviceManager.jsx";
import ProfileKeysCard from "../features/profile/ProfileKeysCard.jsx";
import Icon from "../components/Icon.jsx";

export default function ProfilePage({
  profile,
  sessionToken,
  account,
  theme,
  onThemeChange,
  onLogout,
  busy,
  onCurrentDeviceRevoked,
}) {
  return (
    <div className="ws-section profile-page">
      <ProfileKeysCard
        publicKey={profile.publicKey}
        privateKey={profile.privateKey}
        keyError={profile.keyError}
        copyNote={profile.copyNote}
        hasPublicKey={profile.hasPublicKey}
        onCopyPublic={() => profile.copyValue(profile.publicKey, "Public key")}
        onCopyPrivate={() =>
          profile.copyValue(profile.privateKey, "Private key")
        }
        onTogglePrivate={profile.togglePrivateKey}
      />

      <DeviceManager
        sessionToken={sessionToken}
        onCurrentDeviceRevoked={onCurrentDeviceRevoked}
      />

      <section className="ws-mobile-preferences">
        <h3>This device</h3>
        <p className="device-hint">Signed in as {account.display_name}</p>
        <div className="ws-theme">
          <span className="ws-theme-label">
            <Icon icon={theme === "dark" ? Moon : Sun} size={15} /> Theme
          </span>
          <div className="ws-theme-buttons">
            <button
              type="button"
              className={theme === "light" ? "active" : ""}
              onClick={() => onThemeChange("light")}
              aria-pressed={theme === "light"}
            >
              Light
            </button>
            <button
              type="button"
              className={theme === "dark" ? "active" : ""}
              onClick={() => onThemeChange("dark")}
              aria-pressed={theme === "dark"}
            >
              Dark
            </button>
          </div>
        </div>
        <button
          type="button"
          className="secondary"
          onClick={onLogout}
          disabled={busy}
        >
          <Icon icon={LogOut} size={15} /> Log out
        </button>
      </section>
    </div>
  );
}
