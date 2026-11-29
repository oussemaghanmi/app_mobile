// Ajout d'un appareil par QR (#137) : jeton du soignant, saisie manuelle, modèle inconnu, adresse jamais ouverte.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ScanDeviceScreen from './ScanDeviceScreen';
import * as api from '../api';
import type { CameraError } from '../camera';

vi.mock('../api', async () => ({
  ...(await vi.importActual<typeof api>('../api')),
  redeemDeviceEnrollment: vi.fn(),
}));
const redeem = vi.mocked(api.redeemDeviceEnrollment);
const TOKEN = 'ABCDEFGHJKMNPQRSTUVWXYZ234567892';

function fakeScanner() {
  const ctl: { read?: (t: string) => void; fail?: (e: CameraError) => void; stopped: number } = {
    stopped: 0,
  };
  const scan = (_v: HTMLVideoElement, onText: (t: string) => void, onError: (e: CameraError) => void) => {
    ctl.read = onText;
    ctl.fail = onError;
    return () => void (ctl.stopped += 1);
  };
  return { scan, ctl };
}
const renderScreen = (scan: ReturnType<typeof fakeScanner>['scan']) =>
  render(
    <MemoryRouter>
      <ScanDeviceScreen scan={scan} />
    </MemoryRouter>,
  );

describe('<ScanDeviceScreen />', () => {
  beforeEach(() => vi.clearAllMocks());

  it("QR du soignant : l'appareil est rattaché", async () => {
    redeem.mockResolvedValue('device-1');
    const { scan, ctl } = fakeScanner();
    renderScreen(scan);
    await userEvent.click(screen.getByRole('button', { name: 'Scanner un code QR' }));
    await act(async () => ctl.read!(`CRONCARE-ENROLL:1:${TOKEN}`));
    expect(redeem).toHaveBeenCalledWith(TOKEN);
    expect(await screen.findByRole('status')).toHaveTextContent('Appareil ajouté');
  });

  it('code saisi à la main (espaces tolérés) ; code refusé : message clair', async () => {
    redeem.mockRejectedValue(new Error('invalid_enrollment'));
    renderScreen(fakeScanner().scan);
    await userEvent.type(screen.getByLabelText('Code à saisir'), 'ABCD EFGH JKMN PQRS TUVW XYZ2 3456 7892');
    await userEvent.click(screen.getByRole('button', { name: "Ajouter l'appareil" }));
    expect(redeem).toHaveBeenCalledWith(TOKEN);
    expect(await screen.findByRole('alert')).toHaveTextContent('pas valable');
  });

  it("QR d'emballage d'un modèle non testé : repli sans matériel proposé", async () => {
    const { scan, ctl } = fakeScanner();
    renderScreen(scan);
    await userEvent.click(screen.getByRole('button', { name: 'Scanner un code QR' }));
    await act(async () => ctl.read!('(01)09506000134352(21)SN1'));
    expect(screen.getByRole('alert')).toHaveTextContent('pas encore pris en charge');
    expect(redeem).not.toHaveBeenCalled();
  });

  it('adresse lue : affichée, jamais ouverte', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const { scan, ctl } = fakeScanner();
    renderScreen(scan);
    await userEvent.click(screen.getByRole('button', { name: 'Scanner un code QR' }));
    await act(async () => ctl.read!('https://fabricant.example/app'));
    expect(screen.getByRole('alert')).toHaveTextContent('fabricant.example');
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('caméra refusée : message et saisie manuelle toujours possible', async () => {
    const { scan, ctl } = fakeScanner();
    renderScreen(scan);
    await userEvent.click(screen.getByRole('button', { name: 'Scanner un code QR' }));
    act(() => ctl.fail!('denied'));
    expect(screen.getByRole('alert')).toHaveTextContent('caméra est bloquée');
    expect(screen.getByLabelText('Code à saisir')).toBeInTheDocument();
  });
});
