export type DateFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  minimum: string;
  maximum?: string;
};
