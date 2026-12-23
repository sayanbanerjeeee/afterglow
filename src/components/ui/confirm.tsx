import { Modal } from "./dialog";
export function Confirm({
  title,
  message,
  confirm,
  close,
}: {
  title: string;
  message: string;
  confirm: () => void;
  close: () => void;
}) {
  return (
    <Modal title={title} close={close}>
      <p>{message}</p>
      <div className="flex flex-wrap gap-5 mt-6">
        <button className="action" onClick={confirm}>
          {title}
        </button>
        <button onClick={close}>Cancel</button>
      </div>
    </Modal>
  );
}
