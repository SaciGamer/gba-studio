import React, { useState, useEffect } from 'react';
import { Form, Input, Button, Space, message, Image } from 'antd';
import { AntdToken } from '../../common/AntDToken';
import { Content } from 'antd/es/layout/layout';
import { useI18n } from '@/i18n/I18n';
import blanckGBA from '@/img/blankGBA_Studio.jpg';
import samplekGBA from '@/img/Casa_do_Terror_sample_project_example.png';
// TODO(restore-shooter-game): restore this asset import when the Shooter Game template is exposed again.
// import shooterGameGBA from '@/img/shooterGameGBA_Studio.jpg';

const templates = [
  { value: 'Sample Project', imgSrc: samplekGBA, labelKey: 'launcher.sampleTitle', descriptionKey: 'launcher.sampleDescription', templateId: 'sample_project_example' },
  { value: 'Blank Project', imgSrc: blanckGBA, labelKey: 'launcher.blankTitle', descriptionKey: 'launcher.blankDescription', templateId: 'blank' },
  // TODO(restore-shooter-game): uncomment this card and its import to restore the Shooter Game launcher choice.
  // { value: 'Shooter Game', imgSrc: shooterGameGBA, description: 'A data-driven shooter using the reusable Butano kit', templateId: 'shooter_game' },
];

const NewProjectForm = () => {
  const { t } = useI18n();
  const { token } = AntdToken();
    
  const [form] = Form.useForm();
  const [selectedTemplate, setSelectedTemplate] = useState('template no selected');

  const [pathForm, setPathForm] = useState('');
  const [creating, setCreating] = useState(false);
  const selected = templates.find(template => template.value === selectedTemplate);

  const handlePathClick = async () => {
    const { filePath } = await window.electronAPI.selectFolder();
    console.log('..: handlePathClick com path: %s', `${filePath}`);
    window.electronAPI.saveLastUsedPath(`${filePath}`)
    setPathForm(filePath);
    form.setFieldsValue({ path: filePath });
  };

  const handlePathChange = (e: any) => {
    const path = e.target.value;
    // console.log('..: handlePathChange com path: %s', `${path}`);
    window.electronAPI.saveLastUsedPath(`${path}`)
    setPathForm(path);
    form.setFieldsValue({ path: path });
  };

  useEffect(() => {
    // Salvar a aba "lastUsedSplashTab"
    window.electronAPI.saveLastSplashTab('new_project');

    // Carregar o último caminho utilizado
    window.electronAPI.loadLastUsedPath().then((lastPath: string) => {
      console.log('..: newProject tab lastPath: ', lastPath)
      setPathForm(lastPath);
      form.setFieldsValue({ path: lastPath });

      handleTemplateSelect('Sample Project'); // Seleciona o primeiro template da lista.
    });
  }, []);

  const handleTemplateSelect = (value: any) => {
    setSelectedTemplate(value);
    const tpl = templates.find(t => t.value === value)?.templateId ?? value;
    form.setFieldsValue({ template: tpl })
  };

  const handleSubmit = async (values: any) => {
    console.log('..: Criando projeto: Name: %s, Path: %s, Template: %s', values.projectName, values.path, values.template);
    const pathToProject = await window.electronAPI.pathJoin(values.path, values.projectName);
    const exists = await window.electronAPI.checkProjectFile(pathToProject);
    
    if (!exists) {
      // Lógica para criar o projeto
      setCreating(true);
      // values.template is now the templateId (e.g. 'sample_project_example' or 'blank')
      const createdPath = await window.electronAPI.createProjectPath(pathToProject, values.template)
      console.log('..: Path criado: ', createdPath);

      const pathWithFileProject = await window.electronAPI.pathJoin(createdPath, `${values.projectName}.gbaproj`);
      window.electronAPI.send('load-project-window', pathWithFileProject);
    } else {
      message.error(t('launcher.projectExists'));
    }
    
  };

  return (
    <Content style={{ height: 'calc(100vh - 10px)', padding: '20px'/*, overflowY: 'auto'*/ }}>
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ rowGap: '8px'}}>
        <Form.Item label={t('launcher.projectName')} name="projectName" rules={[{ required: true, message: t('launcher.projectNameRequired') }]} style={{ marginBottom: '8px' }}>
          <Input dir="auto" aria-label={t('launcher.projectName')} />
        </Form.Item>
        <Form.Item label={t('launcher.path')} name="path" rules={[{ required: true, message: t('launcher.pathRequired') }]} style={{ marginBottom: '8px' }}>
          <Space.Compact block>
            <Input dir="ltr" aria-label={t('launcher.path')} style={{ width: 'calc(100% - 32px)' }} value={pathForm} onChange={handlePathChange} />
            <Button aria-label={t('launcher.browse')} onClick={handlePathClick} style={{ width: '32px' }}>...</Button>
          </Space.Compact>
        </Form.Item>
        <Form.Item label={t('launcher.template')} name="template" rules={[{ required: true, message: t('launcher.templateRequired') }]} style={{ marginBottom: '0px' }}>
          <Space size="middle">
            {templates.map(template => (
              <Content key={template.value} onClick={() => handleTemplateSelect(template.value)} style={{ border: selectedTemplate === template.value ? `3px solid ${token.colorPrimary}` : '3px solid transparent', borderRadius: token.borderRadiusLG, cursor: 'pointer', }}>
                <Image preview={false} src={template.imgSrc} alt={t(template.labelKey)} style={{ width: '80px', height: '80px', objectFit: 'cover', borderRadius: token.borderRadiusSM, }} />
              </Content>
            ))}
          </Space>
        </Form.Item>
        <Form.Item label={t(selected?.labelKey ?? 'launcher.selectTemplate')} style={{ marginBottom: '8px' }}>
          {selected ? t(selected.descriptionKey) : null}
        </Form.Item>
        <Form.Item>
          <Button loading={creating} disabled={creating} type="primary" htmlType="submit" style={{ border: 'none', boxShadow: 'none' }}>
            {t(creating ? 'launcher.creating' : 'launcher.createProject')}
          </Button>
        </Form.Item>
      </Form>
    </Content>
  );
};

export default NewProjectForm;
