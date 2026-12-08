export type Point = { latitude: number; longitude: number };
export type Pin = Point & { id: string; title: string };
export type MapProps = {
  pins: Pin[];
  searchArea?: { center: Point; miles: number };
  selected: string;
  onSelect: (id: string) => void;
};
export type Address = {
  street: string;
  city: string;
  state: string;
  postalCode: string;
  placeId: string;
};
export const emptyAddress: Address = {
  street: '',
  city: '',
  state: '',
  postalCode: '',
  placeId: '',
};
export type Attribution = { provider: string; providerUri?: string };
