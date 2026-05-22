import { useState, type FormEvent } from 'react';

export interface NicknameEntryProps {
  onJoin: (nickname: string) => void;
}

export function NicknameEntry({ onJoin }: NicknameEntryProps) {
  const [value, setValue] = useState('');
  const trimmed = value.trim();
  const canSubmit = trimmed.length > 0;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSubmit) return;
    onJoin(trimmed);
  };

  return (
    <form
      onSubmit={handleSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 320, margin: '64px auto' }}
    >
      <label htmlFor="nickname">닉네임</label>
      <input
        id="nickname"
        name="nickname"
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        autoFocus
        placeholder="닉네임 입력"
        aria-invalid={!canSubmit && value.length > 0}
      />
      <button type="submit" disabled={!canSubmit}>
        입장
      </button>
    </form>
  );
}
