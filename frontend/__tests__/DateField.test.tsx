import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import DateField from '../src/components/DateField';

function pressable(app: ReactTestRenderer, label: string) {
  return app.root.find(
    n => n.props.accessibilityLabel === label && !!n.props.onPress,
  );
}

it('opens the calendar on tap and closes it after a day is picked', async () => {
  const onChange = jest.fn();
  let app!: ReactTestRenderer;
  await act(async () => {
    app = create(
      <DateField label="Due date" value="2027-03-10" onChange={onChange} />,
    );
  });
  expect(JSON.stringify(app.toJSON())).not.toContain('March 2027');
  await act(async () => pressable(app, 'Open calendar').props.onPress());
  expect(JSON.stringify(app.toJSON())).toContain('March 2027');
  await act(async () =>
    pressable(app, 'Choose March 20, 2027').props.onPress(),
  );
  expect(onChange).toHaveBeenCalledWith('2027-03-20');
  expect(JSON.stringify(app.toJSON())).not.toContain('March 2027');
  await act(async () => app.unmount());
});

it('still accepts a typed date', async () => {
  const onChange = jest.fn();
  let app!: ReactTestRenderer;
  await act(async () => {
    app = create(<DateField label="Due date" value="" onChange={onChange} />);
  });
  const input = app.root.find(
    n => n.props.accessibilityLabel === 'Due date' && !!n.props.onChangeText,
  );
  await act(async () => input.props.onChangeText('2027-12-01'));
  expect(onChange).toHaveBeenCalledWith('2027-12-01');
  await act(async () => app.unmount());
});
