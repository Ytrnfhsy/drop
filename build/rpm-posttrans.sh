# Під час оновлення rpm скрипт видалення старої версії виконується останнім
# і забирає команду drop. Повертаємо її.
if [ ! -e /usr/bin/drop ]; then
  rm -f /usr/bin/drop
  if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --install /usr/bin/drop drop /opt/drop/drop 100 || ln -sf /opt/drop/drop /usr/bin/drop
  else
    ln -sf /opt/drop/drop /usr/bin/drop
  fi
fi
