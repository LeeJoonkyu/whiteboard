import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NicknameEntry } from '../../src/ui/NicknameEntry';

describe('NicknameEntry', () => {
  it('disables submit when the input is empty or whitespace-only', () => {
    render(<NicknameEntry onJoin={() => {}} />);
    const submit = screen.getByRole('button', { name: '입장' });
    expect(submit).toBeDisabled();
  });

  it('keeps submit disabled for whitespace-only input', async () => {
    const user = userEvent.setup();
    render(<NicknameEntry onJoin={() => {}} />);
    const input = screen.getByLabelText('닉네임');
    await user.type(input, '   ');
    const submit = screen.getByRole('button', { name: '입장' });
    expect(submit).toBeDisabled();
  });

  it('calls onJoin with the trimmed nickname when submitted', async () => {
    const user = userEvent.setup();
    const onJoin = vi.fn();
    render(<NicknameEntry onJoin={onJoin} />);
    const input = screen.getByLabelText('닉네임');
    await user.type(input, '  alice  ');
    await user.click(screen.getByRole('button', { name: '입장' }));
    expect(onJoin).toHaveBeenCalledWith('alice');
    expect(onJoin).toHaveBeenCalledTimes(1);
  });
});
