import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/contexts/ThemeContext';
import { getInspectionService } from '../../src/services/inspection.service';
import { createRouteForEmpreendimento } from '../../src/services/route.service';
import type { Template } from '../../src/types';

export default function NewRouteScreen() {
  const { empreendimentoId } = useLocalSearchParams<{ empreendimentoId: string }>();
  const router = useRouter();
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getInspectionService(db).getTemplates().then((items) => {
      setTemplates(items);
      if (items.length === 1) setTemplateId(items[0].id);
    });
  }, [db]);

  const save = async () => {
    if (!empreendimentoId || !name.trim() || !templateId) {
      Alert.alert('Dados incompletos', 'Informe o nome e escolha o checklist base.');
      return;
    }
    setSaving(true);
    try {
      const id = await createRouteForEmpreendimento(db, empreendimentoId, templateId, name);
      router.replace({ pathname: '/rotas/[id]', params: { id } });
    } catch (err) {
      Alert.alert('Falha ao criar rotina', err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
          <View>
            <Text style={[styles.title, { color: colors.text }]}>Nova rotina de inspeção</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              A rotina começa vazia. Depois você cria os pontos e escolhe as áreas do checklist.
            </Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Nome da rotina</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Ex.: Inspeção ambiental mensal"
            placeholderTextColor={colors.textLight}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>Checklist base</Text>
          {templates.map((template) => {
            const active = template.id === templateId;
            return (
              <Pressable
                key={template.id}
                onPress={() => setTemplateId(template.id)}
                style={[styles.templateRow, { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primaryLight : colors.background }]}
              >
                <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={18} color={active ? colors.primary : colors.textLight} />
                <View style={styles.templateText}>
                  <Text style={[styles.templateName, { color: colors.text }]}>{template.name}</Text>
                  {template.description ? <Text style={[styles.templateDescription, { color: colors.textSecondary }]}>{template.description}</Text> : null}
                </View>
              </Pressable>
            );
          })}
          {templates.length === 0 ? (
            <ActivityIndicator color={colors.primary} />
          ) : null}
        </View>

        <Pressable style={[styles.save, { backgroundColor: colors.primary, opacity: saving ? 0.6 : 1 }]} onPress={save} disabled={saving}>
          {saving ? <ActivityIndicator color={colors.white} /> : <><Ionicons name="add-circle-outline" size={18} color={colors.white} /><Text style={styles.saveText}>Criar rotina</Text></>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 19, fontWeight: '800' },
  subtitle: { fontSize: 12.5, marginTop: 2 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
  label: { fontSize: 12.5, fontWeight: '600', marginTop: 4 },
  input: { borderWidth: 1, borderRadius: 10, height: 46, paddingHorizontal: 12, fontSize: 15 },
  templateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 10, padding: 11 },
  templateText: { flex: 1 },
  templateName: { fontSize: 14, fontWeight: '600' },
  templateDescription: { fontSize: 11.5, marginTop: 2 },
  save: { height: 48, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  saveText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
