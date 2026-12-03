import { DEFAULT_CENTER, initialView } from './map';

describe('initialView', () => {
  it('centre sur la position choisie, vue de quartier', () => {
    expect(initialView({ lat: 35.8, lng: 10.6 })).toEqual({ lat: 35.8, lng: 10.6, zoom: 16 });
  });
  it('sans position : Tunis, vue de la ville', () => {
    expect(initialView(null)).toEqual({ ...DEFAULT_CENTER, zoom: 12 });
  });
});
