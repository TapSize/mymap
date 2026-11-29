from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
r=Path('.')
(r/'UPDATE-ROUTES.md').write_text('''# Обновление MAP MANAGER и интерфейса

1. Распакуйте `map-manager-routes-update.zip` и загрузите содержимое в корень существующего репозитория с заменой файлов. Сохраните ваш `supabase-config.js`: его в архиве нет.
2. В Supabase SQL Editor выполните только `supabase/004_routes_only_usage.sql`. Ранее выполненные SQL 001/002 повторять не нужно.
3. Дождитесь GitHub Pages deployment и обновите страницу.

Изменения: общая библиотека переименована в настройки карты; личная библиотека содержит только маршруты; общие слои/метки редактирует администратор; видимость у каждого своя. Иконки загружаются из корневой StandartIcons через manifest.json, а галерея общих слоёв использует тот же каталог. Добавлены размеры исходных файлов слоёв и меток. Один исходный файл может содержать несколько слоёв: указанный размер относится к файлу, не к отдельной геометрии.

SQL 004 удаляет из личных manifest ссылки на файлы, иконки и строки слоёв, сохраняя маршруты и настройки их отображения; запрещает новые личные загрузки файлов и добавляет статистику администратору. Он не меняет Weight & Balance и Circuit Flying.

Старые физические файлы Storage не удаляются SQL-запросом: это нельзя делать прямым DELETE storage.objects. Для освобождения занятого места их следует удалить через Storage API или Dashboard. Статистика файлов считает все объекты flight-library, включая старые неиспользуемые; PostgreSQL показан отдельно. Облачная база реального проекта автоматически не изменялась.

Для новых установок выполните 001, затем 004, затем назначьте первого администратора через 002. Для существующих достаточно 004.

Файлы больше 50 MB отклоняются перед добавлением в общую библиотеку. Это соответствует используемому бесплатному плану Supabase. Карточки появляются сразу после локального разбора; облачное сохранение подтверждается отдельным статусом.
''',encoding='utf-8')
for name in ['tmp-change.py','tmp-change2.py','tmp-change3.py','tmp-change4.py','qa-build.cjs']:
 p=r/name
 if p.is_file():p.unlink()
files=[r/n for n in ['index.html','account.js','account.css','account-storage.js','package.json','package-lock.json','UPDATE-ROUTES.md']]
files += [r/'modules/map-manager.html',r/'supabase/004_routes_only_usage.sql']
for directory in ['source','scripts','StandartIcons']:
 files += [p for p in (r/directory).rglob('*') if p.is_file() and '__pycache__' not in p.parts and p.suffix!='.pyc']
target=r.parent/'map-manager-routes-update.zip'
with ZipFile(target,'w',ZIP_DEFLATED,compresslevel=6) as z:
 for p in files:z.write(p,p.relative_to(r).as_posix())
with ZipFile(target) as z:
 assert z.testzip() is None
 assert 'supabase-config.js' not in z.namelist()
 assert not any('mock' in n for n in z.namelist())
print(target.resolve(),target.stat().st_size)
