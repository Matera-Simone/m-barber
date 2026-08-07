/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// ChatPanel ha i suoi test dedicati (via ChatPage.test.tsx): qui basta un
// doppio, cosi' questi test restano concentrati sul comportamento
// dell'overlay (aperto/chiuso, chiusura), non sulla conversazione vera.
jest.mock('@/app/components/ChatPanel', () => ({
  __esModule: true,
  default: () => <div data-testid="chat-panel" />,
}));

import ChatWidget from '@/app/components/ChatWidget';

describe('ChatWidget', () => {
  it('non renderizza nulla quando isOpen e false', () => {
    const { container } = render(<ChatWidget isOpen={false} onClose={jest.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('mostra il pannello con ChatPanel dentro quando isOpen e true', () => {
    render(<ChatWidget isOpen onClose={jest.fn()} />);

    expect(screen.getByTestId('chat-panel')).toBeInTheDocument();
    expect(screen.getByText('Assistente')).toBeInTheDocument();
  });

  it('chiama onClose quando si tocca la X', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    render(<ChatWidget isOpen onClose={onClose} />);

    await user.click(screen.getByLabelText('Chiudi la chat'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
