import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import CalendarPicker from '../src/components/CalendarPicker';

function byLabel(app: ReactTestRenderer, label: string) {
  return app.root.find(
    n => n.props.accessibilityLabel === label && !!n.props.onPress,
  );
}

it('picks a day as YYYY-MM-DD and moves between months', async () => {
  const onChange = jest.fn();
  let app!: ReactTestRenderer;
  await act(async () => {
    app = create(<CalendarPicker value="2027-03-10" onChange={onChange} />);
  });
  expect(JSON.stringify(app.toJSON())).toContain('March 2027');
  await act(async () => byLabel(app, 'Choose March 15, 2027').props.onPress());
  expect(onChange).toHaveBeenCalledWith('2027-03-15');
  await act(async () => byLabel(app, 'Next month').props.onPress());
  expect(JSON.stringify(app.toJSON())).toContain('April 2027');
  await act(async () => app.unmount());
});

it('blocks days before the minimum date', async () => {
  const onChange = jest.fn();
  let app!: ReactTestRenderer;
  await act(async () => {
    app = create(
      <CalendarPicker
        value="2027-03-10"
        minDate="2027-03-10"
        onChange={onChange}
      />,
    );
  });
  expect(byLabel(app, 'Choose March 9, 2027').props.disabled).toBe(true);
  expect(byLabel(app, 'Choose March 10, 2027').props.disabled).toBe(false);
  expect(byLabel(app, 'Previous month').props.disabled).toBe(true);
  await act(async () => app.unmount());
});
