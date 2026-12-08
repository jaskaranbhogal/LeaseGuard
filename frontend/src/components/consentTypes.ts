export type ConsentSection = { title: string; body: string };

export type ConsentProps = {
  intro: string;
  sections: ConsentSection[];
  footnote: string;
  onAccept: () => void | Promise<void>;
  onReadPolicy?: () => void;
  error?: string;
  busy?: boolean;
  onRetry?: () => void;
};
