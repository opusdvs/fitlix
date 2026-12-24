import styles from "./feedback-link.module.css";

const address = "ktp211zdv@yandex.ru";
const subject = encodeURIComponent("Отзыв о Fitlix");

export function FeedbackLink() {
  return (
    <a className={styles.link} href={`mailto:${address}?subject=${subject}`}>
      Обратная связь <span>{address}</span>
    </a>
  );
}
