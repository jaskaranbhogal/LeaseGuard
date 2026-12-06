import React, { useState } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import TimeField, { toTwentyFourHour } from '../src/components/TimeField';

function press(app: ReactTestRenderer, label: string) {
  return act(async () =>
    app.root
      .find(n => n.props.accessibilityLabel === label && !!n.props.onPress)
      .props.onPress(),
  );
}

it('converts 12-hour picks to 24-hour times', () => {
  expect(toTwentyFourHour(12, 0, false)).toBe('00:00');
  expect(toTwentyFourHour(12, 30, true)).toBe('12:30');
  expect(toTwentyFourHour(2, 5, true)).toBe('14:05');
  expect(toTwentyFourHour(9, 59, false)).toBe('09:59');
});

it('picks hour, minutes and PM from the scroll lists', async () => {
  const seen: string[] = [];
  function Harness() {
    const [value, setValue] = useState('');
    return (
      <TimeField
        value={value}
        onChange={v => {
          seen.push(v);
          setValue(v);
        }}
      />
    );
  }
  let app!: ReactTestRenderer;
  await act(async () => {
    app = create(<Harness />);
  });
  await press(app, 'Hour, 9');
  await press(app, 'Set hour 2');
  await press(app, 'Minutes, 00');
  await press(app, 'Set minutes 45');
  await press(app, 'PM');
  expect(seen.at(-1)).toBe('14:45');
  expect(
    app.root.findAll(n => n.props.accessibilityLabel === 'Set minutes 45'),
  ).toHaveLength(0);
  await act(async () => app.unmount());
});
