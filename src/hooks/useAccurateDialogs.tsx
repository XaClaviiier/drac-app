import { useState } from 'react';
import AccurateNotificationDialog from '../components/AccurateNotificationDialog';
import { createPendingResolver } from '../lib/pendingResolver';

interface ConfirmationOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface TextPromptOptions {
  title: string;
  message: string;
  label: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
}

const DEFAULT_NOTICE_TITLE = 'Terjadi Permasalahan pada Pemrosesan';

/**
 * Notifikasi, konfirmasi, dan isian teks bergaya Accurate yang bisa di-`await`.
 * Render `accurateDialogs` sekali di halaman pemakai.
 */
export default function useAccurateDialogs() {
  const [dialog, setDialog] = useState<(ConfirmationOptions & { confirmLabel: string }) | null>(null);
  const [prompt, setPrompt] = useState<(TextPromptOptions & { value: string }) | null>(null);
  const [dialogResolver] = useState(() => createPendingResolver(false));
  const [promptResolver] = useState(() => createPendingResolver<string | null>(null));

  const showAccurateNotice = (message: string, title = DEFAULT_NOTICE_TITLE) => {
    dialogResolver.cancel();
    setDialog({ title, message, confirmLabel: 'OK' });
  };

  const askAccurateConfirmation = (options: ConfirmationOptions) => new Promise<boolean>((resolve) => {
    dialogResolver.begin(resolve);
    setDialog({
      ...options,
      confirmLabel: options.confirmLabel || 'OK',
      cancelLabel: options.cancelLabel || 'Batal',
    });
  });

  const respondToDialog = (confirmed: boolean) => {
    setDialog(null);
    dialogResolver.settle(confirmed);
  };

  const askAccurateText = (options: TextPromptOptions) => new Promise<string | null>((resolve) => {
    promptResolver.begin(resolve);
    setPrompt({ ...options, value: options.initialValue || '' });
  });

  const respondToPrompt = (confirmed: boolean) => {
    const value = confirmed ? prompt?.value.trim() || null : null;
    setPrompt(null);
    promptResolver.settle(value);
  };

  const accurateDialogs = (
    <>
      <AccurateNotificationDialog
        open={Boolean(dialog)}
        title={dialog?.title || DEFAULT_NOTICE_TITLE}
        confirmLabel={dialog?.confirmLabel}
        cancelLabel={dialog?.cancelLabel}
        destructive={dialog?.destructive}
        onClose={() => respondToDialog(false)}
        onConfirm={() => respondToDialog(true)}
      >
        <p className="whitespace-pre-line">{dialog?.message}</p>
      </AccurateNotificationDialog>

      <AccurateNotificationDialog
        open={Boolean(prompt)}
        title={prompt?.title || 'Masukkan Keterangan'}
        confirmLabel={prompt?.confirmLabel || 'Lanjutkan'}
        cancelLabel="Batal"
        inputLabel={prompt?.label}
        inputValue={prompt?.value}
        inputPlaceholder={prompt?.placeholder}
        confirmDisabled={!prompt?.value.trim()}
        onInputChange={(value) => setPrompt(current => current ? { ...current, value } : current)}
        onClose={() => respondToPrompt(false)}
        onConfirm={() => respondToPrompt(true)}
      >
        <p>{prompt?.message}</p>
      </AccurateNotificationDialog>
    </>
  );

  return { showAccurateNotice, askAccurateConfirmation, askAccurateText, accurateDialogs };
}
