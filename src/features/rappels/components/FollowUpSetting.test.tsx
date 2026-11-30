import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { seriousViolations } from '@/test/axe';
import { readFollowUpSettings } from '../followups';
import { FOLLOWUPS_CHANGED } from '../hooks';
import { FollowUpSetting } from './FollowUpSetting';

describe('FollowUpSetting (#204)', () => {
  beforeEach(() => localStorage.clear());

  it('désactivé par défaut ; activer propose le délai (60 minutes par défaut) et reprogramme', async () => {
    const changed = vi.fn();
    window.addEventListener(FOLLOWUPS_CHANGED, changed);
    render(<FollowUpSetting />);
    const box = screen.getByRole('checkbox', { name: "Me redemander si je n'ai pas coché ma prise" });
    expect(box).not.toBeChecked();
    expect(screen.queryByLabelText('Me redemander après')).toBeNull();
    await userEvent.click(box);
    expect(screen.getByLabelText('Me redemander après')).toHaveValue('60');
    await userEvent.selectOptions(screen.getByLabelText('Me redemander après'), '90');
    expect(readFollowUpSettings()).toEqual({ enabled: true, delayMinutes: 90 });
    expect(changed).toHaveBeenCalledTimes(2);
    window.removeEventListener(FOLLOWUPS_CHANGED, changed);
  });

  it('axe : aucune violation sérieuse', async () => {
    const { container } = render(<FollowUpSetting />);
    await userEvent.click(screen.getByRole('checkbox'));
    expect(await seriousViolations(container)).toEqual([]);
  });
});
