import { useState } from 'react';
import { useGame } from '../../game/store';
import { useProgress } from '../../game/progress';
import * as sfx from '../../audio/sfx';
import { AVATAR_NAMES, Avatar } from './ui';

export default function Settings() {
  const name = useGame((s) => s.name);
  const setName = useGame((s) => s.setName);
  const p = useProgress();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="a-grid">
      <div className="ac span-7">
        <div className="ac-h">
          <b>Profile</b>
        </div>
        <div className="profile-row">
          <Avatar i={p.avatar} size={84} />
          <div className="field">
            <label htmlFor="nm">Name at the table</label>
            <input id="nm" maxLength={12} placeholder="Guest" value={name} onChange={(e) => setName(e.target.value.replace(/[^\w .-]/g, ''))} />
            <small>Up to 12 characters. Other players see it on chain.</small>
          </div>
        </div>
        <label className="lbl">Avatar</label>
        <div className="avatar-pick">
          {AVATAR_NAMES.map((n, i) => (
            <button
              key={n}
              className={p.avatar === i ? 'on' : ''}
              onClick={() => {
                p.setAvatar(i);
                sfx.initAudio();
                sfx.playClick();
              }}
              data-tip={n}
              aria-label={n}
            >
              <Avatar i={i} size={56} mood={p.avatar === i ? 'smug' : 'happy'} />
            </button>
          ))}
        </div>
      </div>
      <div className="span-5 col">
        <div className="ac">
          <div className="ac-h">
            <b>Sound</b>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={p.sound}
              onChange={(e) => {
                p.setSound(e.target.checked);
                if (e.target.checked) {
                  sfx.initAudio();
                  sfx.setMuted(false);
                  sfx.playClick();
                }
              }}
            />
            <i />
            Music and effects
          </label>
        </div>
        <div className="ac">
          <div className="ac-h">
            <b>Shortcuts</b>
          </div>
          <ul className="keys">
            <li>
              <kbd>⌘</kbd>
              <kbd>K</kbd> Jump to any page
            </li>
            <li>
              <kbd>1</kbd>–<kbd>8</kbd> Pick a box in game
            </li>
            <li>
              <kbd>Space</kbd> Open the selected box
            </li>
          </ul>
        </div>
        <div className="ac danger">
          <div className="ac-h">
            <b>Reset progress</b>
          </div>
          <p className="muted small">Clears XP, quests, stickers, badges and history in this browser. Tokens you claimed stay in your wallet.</p>
          {confirm ? (
            <div className="row">
              <button
                className="a-btn red sm"
                onClick={() => {
                  p.reset();
                  setConfirm(false);
                }}
              >
                Yes, wipe it
              </button>
              <button className="a-btn ghost sm" onClick={() => setConfirm(false)}>
                Keep it
              </button>
            </div>
          ) : (
            <button className="a-btn ghost sm" onClick={() => setConfirm(true)}>
              Reset…
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
