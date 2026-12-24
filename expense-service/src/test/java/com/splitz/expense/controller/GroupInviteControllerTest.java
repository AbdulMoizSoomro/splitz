package com.splitz.expense.controller;

import static org.hamcrest.Matchers.aMapWithSize;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.splitz.expense.dto.CreatedGroupInviteDTO;
import com.splitz.expense.dto.GroupDTO;
import com.splitz.expense.dto.GroupInviteDTO;
import com.splitz.expense.dto.GroupInvitePreviewDTO;
import com.splitz.expense.exception.InactiveInviteException;
import com.splitz.expense.exception.ResourceNotFoundException;
import com.splitz.expense.service.GroupInviteService;
import com.splitz.security.JwtRequestFilter;
import com.splitz.security.JwtUtil;
import com.splitz.security.authorization.SharedSecurityAuthorizer;
import jakarta.servlet.FilterChain;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.MockMvc;

/** The HTTP shape of the invite endpoints. Who may call them is in GroupInviteIntegrationTest. */
@WebMvcTest(GroupInviteController.class)
@AutoConfigureMockMvc(addFilters = false)
class GroupInviteControllerTest {

  private static final Instant EXPIRY = Instant.parse("2027-01-05T18:30:00Z");

  @Autowired private MockMvc mockMvc;

  @MockBean private GroupInviteService inviteService;
  @MockBean private JwtRequestFilter jwtRequestFilter;
  @MockBean private JwtUtil jwtUtil;
  @MockBean private SharedSecurityAuthorizer splitzAuthorizer;

  @BeforeEach
  void setUp() throws Exception {
    doAnswer(
            invocation -> {
              FilterChain chain = invocation.getArgument(2);
              chain.doFilter(invocation.getArgument(0), invocation.getArgument(1));
              return null;
            })
        .when(jwtRequestFilter)
        .doFilter(any(), any(), any());
    when(splitzAuthorizer.getCurrentUserId()).thenReturn(1L);
    when(splitzAuthorizer.resolveCurrentUserId()).thenReturn(Optional.of(1L));
  }

  @Test
  void createInvite_ReturnsTheTokenAndWhenItExpires() throws Exception {
    when(inviteService.createInvite(10L, 1L))
        .thenReturn(new CreatedGroupInviteDTO("secret", EXPIRY));

    mockMvc
        .perform(post("/groups/10/invites"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.token").value("secret"))
        .andExpect(jsonPath("$.expiresAt").value("2027-01-05T18:30:00Z"));
  }

  @Test
  void getLiveInvites_ReturnsWhoMadeEachLinkAndWhenItExpires() throws Exception {
    when(inviteService.getLiveInvites(10L)).thenReturn(List.of(new GroupInviteDTO(3L, EXPIRY)));

    mockMvc
        .perform(get("/groups/10/invites"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0]").value(aMapWithSize(2)))
        .andExpect(jsonPath("$[0].createdBy").value(3))
        .andExpect(jsonPath("$[0].expiresAt").value("2027-01-05T18:30:00Z"));
  }

  @Test
  void revokeInvites_ReturnsNoContent() throws Exception {
    mockMvc.perform(delete("/groups/10/invites")).andExpect(status().isNoContent());

    verify(inviteService).revokeInvites(10L, 1L);
  }

  @Test
  void previewInvite_AsksAsTheSignedInUserOrAsNobody() throws Exception {
    when(inviteService.previewInvite("secret", 1L))
        .thenReturn(new GroupInvitePreviewDTO("Flat 12", "Maya", 10L));
    mockMvc
        .perform(get("/invites/secret"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.joinedGroupId").value(10));

    when(splitzAuthorizer.resolveCurrentUserId()).thenReturn(Optional.empty());
    when(inviteService.previewInvite("secret", null))
        .thenReturn(new GroupInvitePreviewDTO("Flat 12", "Maya", null));
    mockMvc
        .perform(get("/invites/secret"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.groupName").value("Flat 12"))
        .andExpect(jsonPath("$.invitedBy").value("Maya"))
        .andExpect(jsonPath("$.joinedGroupId").isEmpty());
  }

  @Test
  void acceptInvite_ReturnsTheGroup() throws Exception {
    when(inviteService.acceptInvite("secret", 1L)).thenReturn(GroupDTO.builder().id(10L).build());

    mockMvc
        .perform(post("/invites/secret/accept"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(10));
  }

  @Test
  void aDeadLinkIsGoneAndAnUnknownOneNotFound() throws Exception {
    when(inviteService.previewInvite("old", 1L))
        .thenThrow(new InactiveInviteException("This invite link has expired or was turned off"));
    mockMvc
        .perform(get("/invites/old"))
        .andExpect(status().isGone())
        .andExpect(jsonPath("$.title").value("Invite Link No Longer Works"))
        .andExpect(jsonPath("$.detail").value("This invite link has expired or was turned off"));

    when(inviteService.previewInvite("typo", 1L))
        .thenThrow(new ResourceNotFoundException("Invite link not found"));
    mockMvc.perform(get("/invites/typo")).andExpect(status().isNotFound());
  }
}
