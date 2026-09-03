/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Modal from '@/app/components/Modal';

describe('Modal', () => {
  it('mostra il titolo e il contenuto', () => {
    render(
      <Modal title="Martedi" onClose={jest.fn()}>
        <p>Contenuto</p>
      </Modal>
    );

    expect(screen.getByRole('heading', { name: 'Martedi' })).toBeInTheDocument();
    expect(screen.getByText('Contenuto')).toBeInTheDocument();
  });

  it('il tap sulla X chiama onClose', async () => {
    const onClose = jest.fn();
    const user = userEvent.setup();
    render(
      <Modal title="Martedi" onClose={onClose}>
        <p>Contenuto</p>
      </Modal>
    );

    await user.click(screen.getByRole('button', { name: 'Chiudi' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('il tap sull-overlay (fuori dalla card) chiama onClose', async () => {
    const onClose = jest.fn();
    const user = userEvent.setup();
    render(
      <Modal title="Martedi" onClose={onClose}>
        <p>Contenuto</p>
      </Modal>
    );

    await user.click(screen.getByRole('dialog').querySelector('[aria-hidden="true"]')!);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('e- accessibile come dialog modale', () => {
    render(
      <Modal title="Martedi" onClose={jest.fn()}>
        <p>Contenuto</p>
      </Modal>
    );

    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
  });
});
