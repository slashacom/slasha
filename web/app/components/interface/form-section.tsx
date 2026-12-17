import { FormCard } from '~/components/interface/form-card';

type FormSectionProps = {
  title: string;
  description?: string;
  children: React.ReactNode;
};

export function FormSection(props: FormSectionProps) {
  const { title, description, children } = props;

  return (
    <FormCard title={title} description={description}>
      {children}
    </FormCard>
  );
}
