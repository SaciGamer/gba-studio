import type { AppLanguage } from '../../../../shared/i18n/languages';

const english = {
  'launcher.new': 'New',
  'launcher.recent': 'Recent',
  'launcher.documentation': 'Documentation',
  'launcher.credits': 'Credits',
  'launcher.openProject': 'Open Project',
  'launcher.contributors': 'Contributors',
  'launcher.imageAlt': 'GBA Studio image',
  'launcher.projectRemoved': '{name} removed from recent projects.',
  'launcher.recentMissing': 'Project {name} was not found.',
  'launcher.emptyRecents': 'No recent projects.',
  'launcher.removeRecent': 'Remove {name} from recent projects',
  'launcher.projectName': 'Project Name',
  'launcher.path': 'Path',
  'launcher.template': 'Template',
  'launcher.projectNameRequired': 'Please input the project name!',
  'launcher.pathRequired': 'Please input the path!',
  'launcher.templateRequired': 'Please select the template!',
  'launcher.browse': 'Browse for a project folder',
  'launcher.selectTemplate': 'Select a template',
  'launcher.sampleTitle': 'Sample Project',
  'launcher.sampleDescription': 'A GBA template containing examples',
  'launcher.blankTitle': 'Blank Project',
  'launcher.blankDescription': 'A completely blank canvas',
  'launcher.projectExists': 'The project already exists.',
  'launcher.createProject': 'Create Project',
  'launcher.creating': 'Creating…',
};

export const launcherCatalogs: Record<AppLanguage, Record<keyof typeof english, string>> = {
  en_US: english,
  pt_BR: {
    'launcher.new': 'Novo', 'launcher.recent': 'Recentes', 'launcher.documentation': 'Documentação', 'launcher.credits': 'Créditos', 'launcher.openProject': 'Abrir projeto',
    'launcher.contributors': 'Colaboradores', 'launcher.imageAlt': 'Imagem do GBA Studio', 'launcher.projectRemoved': '{name} removido dos projetos recentes.', 'launcher.recentMissing': 'O projeto {name} não foi encontrado.', 'launcher.emptyRecents': 'Nenhum projeto recente.', 'launcher.removeRecent': 'Remover {name} dos projetos recentes',
    'launcher.projectName': 'Nome do projeto', 'launcher.path': 'Caminho', 'launcher.template': 'Modelo', 'launcher.projectNameRequired': 'Informe o nome do projeto!', 'launcher.pathRequired': 'Informe o caminho!', 'launcher.templateRequired': 'Selecione um modelo!', 'launcher.browse': 'Procurar uma pasta para o projeto', 'launcher.selectTemplate': 'Selecione um modelo',
    'launcher.sampleTitle': 'Projeto de exemplo', 'launcher.sampleDescription': 'Um modelo de GBA com exemplos', 'launcher.blankTitle': 'Projeto em branco', 'launcher.blankDescription': 'Um projeto completamente vazio', 'launcher.projectExists': 'O projeto já existe.', 'launcher.createProject': 'Criar projeto', 'launcher.creating': 'Criando…',
  },
  es_ES: {
    'launcher.new': 'Nuevo', 'launcher.recent': 'Recientes', 'launcher.documentation': 'Documentación', 'launcher.credits': 'Créditos', 'launcher.openProject': 'Abrir proyecto',
    'launcher.contributors': 'Colaboradores', 'launcher.imageAlt': 'Imagen de GBA Studio', 'launcher.projectRemoved': '{name} eliminado de los proyectos recientes.', 'launcher.recentMissing': 'No se encontró el proyecto {name}.', 'launcher.emptyRecents': 'No hay proyectos recientes.', 'launcher.removeRecent': 'Eliminar {name} de los proyectos recientes',
    'launcher.projectName': 'Nombre del proyecto', 'launcher.path': 'Ruta', 'launcher.template': 'Plantilla', 'launcher.projectNameRequired': '¡Introduce el nombre del proyecto!', 'launcher.pathRequired': '¡Introduce la ruta!', 'launcher.templateRequired': '¡Selecciona una plantilla!', 'launcher.browse': 'Buscar una carpeta para el proyecto', 'launcher.selectTemplate': 'Selecciona una plantilla',
    'launcher.sampleTitle': 'Proyecto de ejemplo', 'launcher.sampleDescription': 'Una plantilla de GBA con ejemplos', 'launcher.blankTitle': 'Proyecto en blanco', 'launcher.blankDescription': 'Un proyecto completamente vacío', 'launcher.projectExists': 'El proyecto ya existe.', 'launcher.createProject': 'Crear proyecto', 'launcher.creating': 'Creando…',
  },
  fr_FR: {
    'launcher.new': 'Nouveau', 'launcher.recent': 'Récents', 'launcher.documentation': 'Documentation', 'launcher.credits': 'Crédits', 'launcher.openProject': 'Ouvrir un projet',
    'launcher.contributors': 'Contributeurs', 'launcher.imageAlt': 'Image de GBA Studio', 'launcher.projectRemoved': '{name} retiré des projets récents.', 'launcher.recentMissing': 'Le projet {name} est introuvable.', 'launcher.emptyRecents': 'Aucun projet récent.', 'launcher.removeRecent': 'Retirer {name} des projets récents',
    'launcher.projectName': 'Nom du projet', 'launcher.path': 'Chemin', 'launcher.template': 'Modèle', 'launcher.projectNameRequired': 'Saisissez le nom du projet !', 'launcher.pathRequired': 'Saisissez le chemin !', 'launcher.templateRequired': 'Sélectionnez un modèle !', 'launcher.browse': 'Choisir un dossier pour le projet', 'launcher.selectTemplate': 'Sélectionnez un modèle',
    'launcher.sampleTitle': 'Projet exemple', 'launcher.sampleDescription': 'Un modèle GBA contenant des exemples', 'launcher.blankTitle': 'Projet vierge', 'launcher.blankDescription': 'Un projet entièrement vide', 'launcher.projectExists': 'Le projet existe déjà.', 'launcher.createProject': 'Créer le projet', 'launcher.creating': 'Création…',
  },
  ar_SA: {
    'launcher.new': 'جديد', 'launcher.recent': 'المشاريع الأخيرة', 'launcher.documentation': 'التوثيق', 'launcher.credits': 'فريق العمل', 'launcher.openProject': 'فتح مشروع',
    'launcher.contributors': 'المساهمون', 'launcher.imageAlt': 'صورة GBA Studio', 'launcher.projectRemoved': 'تمت إزالة {name} من المشاريع الأخيرة.', 'launcher.recentMissing': 'لم يُعثر على المشروع {name}.', 'launcher.emptyRecents': 'لا توجد مشاريع حديثة.', 'launcher.removeRecent': 'إزالة {name} من المشاريع الأخيرة',
    'launcher.projectName': 'اسم المشروع', 'launcher.path': 'المسار', 'launcher.template': 'القالب', 'launcher.projectNameRequired': 'أدخل اسم المشروع!', 'launcher.pathRequired': 'أدخل المسار!', 'launcher.templateRequired': 'اختر قالبًا!', 'launcher.browse': 'اختيار مجلد للمشروع', 'launcher.selectTemplate': 'اختر قالبًا',
    'launcher.sampleTitle': 'مشروع نموذجي', 'launcher.sampleDescription': 'قالب GBA يحتوي على أمثلة', 'launcher.blankTitle': 'مشروع فارغ', 'launcher.blankDescription': 'مشروع فارغ تمامًا', 'launcher.projectExists': 'المشروع موجود بالفعل.', 'launcher.createProject': 'إنشاء مشروع', 'launcher.creating': 'جارٍ الإنشاء…',
  },
};
