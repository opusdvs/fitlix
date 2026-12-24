import { ButtonLink, DayCell } from "../shared/ui";
import { PublicPage } from "./public-page";
import styles from "./page.module.css";

export const metadata = {
  title: "Fitlix — Дневник тренировок",
  description:
    "Записывайте подходы, следите за регулярностью и сравнивайте результаты с прошлой тренировкой.",
};

function WeekExample() {
  return (
    <section className={styles.week} aria-labelledby="week-title">
      <h2 id="week-title">Тренировки по дням</h2>
      <p>
        Начните с первой тренировки. Дневник сохранит результаты и покажет их при следующем занятии.
      </p>
      <div className={styles.calendar}>
        <div className={styles.summary}>
          <span>2 тренировки</span>
          <span>14–20 декабря</span>
        </div>
        <div className={styles.days}>
          {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((weekday, index) => {
            const day = 14 + index;
            const marked = day === 15 || day === 18;
            return (
              <div key={weekday}>
                <span>{weekday}</span>
                <DayCell
                  dateTime={`2026-12-${day}`}
                  marked={marked}
                  className={day === 18 ? styles.latest : undefined}
                  aria-label={`${day} декабря, ${marked ? "1 тренировка" : "нет тренировок"}`}
                >
                  {day}
                </DayCell>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <PublicPage variant="home">
      <div className={styles.start}>
        <WeekExample />
        <ButtonLink href="/login" prefetch={false}>
          Войти или зарегистрироваться
        </ButtonLink>
        <p>Бесплатно. Для входа нужна только почта.</p>
        <ButtonLink
          href="https://github.com/opusdvs/fitlix/releases/download/v0.1.0/fitlix-0.1.0-3.apk"
          prefetch={false}
          variant="secondary"
        >
          Скачать APK для Android
        </ButtonLink>
        <p>Версия 0.1.0 · Android 8.0 и новее</p>
      </div>
    </PublicPage>
  );
}
