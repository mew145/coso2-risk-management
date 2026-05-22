-- CreateIndex
CREATE INDEX "audit_logs_userId_idx" ON "audit_logs"("userId");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "audit_projects_clientId_idx" ON "audit_projects"("clientId");

-- CreateIndex
CREATE INDEX "audit_projects_managerId_idx" ON "audit_projects"("managerId");

-- CreateIndex
CREATE INDEX "audit_projects_supervisorId_idx" ON "audit_projects"("supervisorId");

-- CreateIndex
CREATE INDEX "audit_projects_status_idx" ON "audit_projects"("status");

-- CreateIndex
CREATE INDEX "backup_records_createdById_idx" ON "backup_records"("createdById");

-- CreateIndex
CREATE INDEX "backup_records_createdAt_idx" ON "backup_records"("createdAt");

-- CreateIndex
CREATE INDEX "coso_components_templateId_idx" ON "coso_components"("templateId");

-- CreateIndex
CREATE INDEX "expert_diagnoses_instanceId_idx" ON "expert_diagnoses"("instanceId");

-- CreateIndex
CREATE INDEX "factors_componentId_idx" ON "factors"("componentId");

-- CreateIndex
CREATE INDEX "factors_parentId_idx" ON "factors"("parentId");

-- CreateIndex
CREATE INDEX "file_records_entityType_entityId_idx" ON "file_records"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "file_records_uploadedById_idx" ON "file_records"("uploadedById");

-- CreateIndex
CREATE INDEX "fuzzy_rules_componentId_idx" ON "fuzzy_rules"("componentId");

-- CreateIndex
CREATE INDEX "fuzzy_rules_isActive_idx" ON "fuzzy_rules"("isActive");

-- CreateIndex
CREATE INDEX "kri_history_kriId_idx" ON "kri_history"("kriId");

-- CreateIndex
CREATE INDEX "kri_history_calculatedAt_idx" ON "kri_history"("calculatedAt");

-- CreateIndex
CREATE INDEX "kris_projectId_idx" ON "kris"("projectId");

-- CreateIndex
CREATE INDEX "kris_componentId_idx" ON "kris"("componentId");

-- CreateIndex
CREATE INDEX "kris_isActive_idx" ON "kris"("isActive");

-- CreateIndex
CREATE INDEX "main_questions_factorId_idx" ON "main_questions"("factorId");

-- CreateIndex
CREATE INDEX "membership_function_configs_factorId_idx" ON "membership_function_configs"("factorId");

-- CreateIndex
CREATE INDEX "mitigation_plans_riskId_idx" ON "mitigation_plans"("riskId");

-- CreateIndex
CREATE INDEX "notifications_userId_isRead_idx" ON "notifications"("userId", "isRead");

-- CreateIndex
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "oauth_accounts_userId_idx" ON "oauth_accounts"("userId");

-- CreateIndex
CREATE INDEX "password_reset_tokens_userId_idx" ON "password_reset_tokens"("userId");

-- CreateIndex
CREATE INDEX "project_auditors_auditorId_idx" ON "project_auditors"("auditorId");

-- CreateIndex
CREATE INDEX "question_responses_mainQuestionId_idx" ON "question_responses"("mainQuestionId");

-- CreateIndex
CREATE INDEX "questionnaire_instances_projectId_idx" ON "questionnaire_instances"("projectId");

-- CreateIndex
CREATE INDEX "questionnaire_instances_auditorId_idx" ON "questionnaire_instances"("auditorId");

-- CreateIndex
CREATE INDEX "questionnaire_instances_templateId_idx" ON "questionnaire_instances"("templateId");

-- CreateIndex
CREATE INDEX "questionnaire_instances_status_idx" ON "questionnaire_instances"("status");

-- CreateIndex
CREATE INDEX "risks_projectId_idx" ON "risks"("projectId");

-- CreateIndex
CREATE INDEX "risks_componentId_idx" ON "risks"("componentId");

-- CreateIndex
CREATE INDEX "risks_responsibleUserId_idx" ON "risks"("responsibleUserId");

-- CreateIndex
CREATE INDEX "risks_riskLevel_idx" ON "risks"("riskLevel");

-- CreateIndex
CREATE INDEX "risks_status_idx" ON "risks"("status");

-- CreateIndex
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- CreateIndex
CREATE INDEX "sub_question_checks_subQuestionId_idx" ON "sub_question_checks"("subQuestionId");

-- CreateIndex
CREATE INDEX "sub_questions_mainQuestionId_idx" ON "sub_questions"("mainQuestionId");

-- CreateIndex
CREATE INDEX "workflow_transitions_instanceId_idx" ON "workflow_transitions"("instanceId");

-- CreateIndex
CREATE INDEX "workflow_transitions_projectId_idx" ON "workflow_transitions"("projectId");

-- CreateIndex
CREATE INDEX "workflow_transitions_userId_idx" ON "workflow_transitions"("userId");
